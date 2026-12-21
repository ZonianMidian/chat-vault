import { getTwitchUsers, twitchUserPage } from '#lib/providers/twitch/users.server.ts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { badgeUserDisplay } from '#lib/utils/usage.ts';
import { getServerProvider } from '../providers';
import { badgeUsers } from '../api/channels';

vi.mock('#lib/server/redis.ts', () => ({ getRedis: () => null }));
vi.mock('#lib/server/logger.ts', () => ({
	log: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}));

afterEach(() => vi.unstubAllGlobals());

const profile = (id: string) => ({
	id,
	login: `user${id}`,
	displayName: `User${id}`,
	profileImageURL: `https://example.com/${id}.png`
});

const idOf = (value: string) => value.replace('user', '');

function mockSources(
	catalog?: { url: string; body: unknown },
	{ hidden = ['2', '3'], gone = ['3'] } = {}
) {
	const batches: string[][] = [];
	const lookups: string[][] = [];
	const fetch = vi.fn(async (input: string | URL, init?: RequestInit) => {
		if (catalog && String(input) === catalog.url) return Response.json(catalog.body);
		expect(String(input)).toBe('https://gql.twitch.tv/gql');
		const { query, variables } = JSON.parse(String(init?.body));
		if (query.includes('UserLookup')) {
			const values = Object.values<string>(variables);
			expect(query).toContain('lookupType: ALL');
			lookups.push(values);
			const data = Object.fromEntries(
				values.map((value, i) => [
					`u${i}`,
					gone.includes(idOf(value)) ? null : profile(idOf(value))
				])
			);
			return Response.json({ data });
		}
		const values: string[] = variables.values;
		const logins = values[0].startsWith('user');
		expect(query).toContain(logins ? 'users(logins: $values)' : 'users(ids: $values)');
		expect(query).toContain(logins ? '[String!]!' : '[ID!]!');
		batches.push(values);
		const users = values
			.filter((value) => !hidden.includes(idOf(value)))
			.map((value) => profile(idOf(value)));
		return Response.json({ data: { users: users.reverse() } });
	});
	vi.stubGlobal('fetch', fetch);
	return { batches, lookups, fetch };
}

describe('bulk Twitch users', () => {
	it.each(['ids', 'logins'] as const)(
		'chunks %s, recovers hidden accounts and skips unknown ones',
		async (key) => {
			const { batches, lookups } = mockSources();
			const ids = Array.from({ length: 203 }, (_, i) => String(i + 1));
			const values = key === 'ids' ? ids : ids.map((id) => profile(id).login);
			const list = await getTwitchUsers(key, values);
			expect(batches.map((batch) => batch.length)).toEqual([100, 100, 3]);
			expect(batches.flat()).toEqual(values);
			expect(lookups).toEqual([values.slice(1, 3)]);
			expect(list.map(({ id }) => id)).toEqual(ids.filter((id) => id !== '3'));
			expect(list[0]).toEqual({
				id: '1',
				username: 'User1',
				avatar: 'https://example.com/1.png',
				platform: 'twitch'
			});
		}
	);
});

describe('hidden Twitch accounts', () => {
	it('looks them up in chunks under the root alias limit', async () => {
		const ids = Array.from({ length: 40 }, (_, i) => String(i + 1));
		const { lookups } = mockSources(undefined, { hidden: ids, gone: [] });
		const list = await getTwitchUsers('ids', ids);
		expect(lookups.map((chunk) => chunk.length)).toEqual([15, 15, 10]);
		expect(list.map(({ id }) => id)).toEqual(ids);
	});
});

describe('7TV cosmetic users', () => {
	const stv = '01M506NG7PVVM4377YSZCWTW7G';
	const placeholder = 'User not found or has no twitch connection';
	const ids = Array.from({ length: 40 }, (_, i) => String(i + 101));
	const entries = ids.map((id, i) => (i === 5 || i === 20 ? placeholder : id));
	const found = entries.filter((id) => id !== placeholder && id !== '103');

	it('fills pages past owners without a Twitch account and loads two pages ahead', async () => {
		const { batches, fetch: twitch } = mockSources(undefined, {
			hidden: ['102', '103'],
			gone: ['103']
		});
		const requests: string[] = [];
		vi.stubGlobal(
			'fetch',
			vi.fn(async (input: string | URL, init?: RequestInit) => {
				const url = new URL(String(input));
				if (url.host !== 'api.lilb.dev') return twitch(input, init);
				requests.push(url.search);
				const offset = Number(url.searchParams.get('offset'));
				const limit = Number(url.searchParams.get('limit'));
				const users = entries.slice(offset, offset + limit);
				return Response.json({ userCount: 3, ownerCount: entries.length, users });
			})
		);
		const page = (n: number) => badgeUsers('7tv', stv, new URLSearchParams(`page=${n}`));

		const first = await page(1);
		expect(first).toEqual({ total: found.length, list: expect.any(Array) });
		expect(first.list.map(({ id }) => id)).toEqual(found.slice(0, 18));
		// 33 users found in the first 36 owners can't fill page 2
		await vi.waitFor(() =>
			expect(requests).toEqual(['?limit=36&offset=0', '?limit=36&offset=36'])
		);

		const second = await page(2);
		expect(second.list.map(({ id }) => id)).toEqual(found.slice(18, 36));
		expect(second.total).toBe(found.length);
		expect((await page(3)).list.map(({ id }) => id)).toEqual(found.slice(36));
		expect(requests).toHaveLength(2);
		expect(batches).toHaveLength(2);
	});
});

describe('badge users', () => {
	const ids = Array.from({ length: 21 }, (_, i) => String(i + 1));
	const sources = [
		{
			provider: 'ffz',
			id: '2',
			values: ids,
			url: 'https://api.frankerfacez.com/v1/badges/ids',
			body: {
				badges: [{ id: 2, title: 'Bot', urls: { 1: 'https://example.com/bot.png' } }],
				users: { 2: [...ids.map(Number), 1], 3: [22] }
			}
		},
		{
			provider: 'bttv',
			id: '1',
			values: ids,
			url: 'https://api.betterttv.net/3/cached/badges/twitch',
			body: [...ids, '1', '22'].map((providerId) => ({
				providerId,
				badge: {
					type: providerId === '22' ? 2 : 1,
					description: 'Developer',
					svg: 'https://cdn.betterttv.net/badges/developer.svg'
				}
			}))
		}
	];

	it.each(sources)(
		'paginates and caches $provider users; identical user lists share Twitch lookups',
		async (source) => {
			const { batches, fetch } = mockSources(source);
			const page = (n: number) =>
				badgeUsers(source.provider, source.id, new URLSearchParams(`page=${n}`));
			const second = await page(2);
			expect(second.total).toBe(20);
			expect(second.list.map(({ id }) => id)).toEqual(['20', '21']);
			expect((await page(1)).list.map(({ id }) => id)).toEqual(
				ids.filter((id) => id !== '3').slice(0, 18)
			);
			expect(await page(2)).toEqual(second);
			expect(await page(3)).toEqual({ total: 20, list: [] });
			const reused = source.provider === 'bttv';
			expect(batches).toEqual(reused ? [] : [source.values]);
			expect(fetch).toHaveBeenCalledTimes(reused ? 1 : 3);
		}
	);

	it('fills pages from the next window when Twitch cannot find some users', async () => {
		const gone = Array.from({ length: 12 }, (_, i) => String((i + 1) * 3));
		const { batches } = mockSources(undefined, { hidden: gone, gone });
		const values = Array.from({ length: 80 }, (_, i) => String(i + 1));
		const found = values.filter((id) => !gone.includes(id));

		const first = await twitchUserPage('ids', values, 1);
		expect(first.list.map(({ id }) => id)).toEqual(found.slice(0, 18));
		// The 24 users found can't fill page 2, so the next window is already on its way
		await vi.waitFor(() =>
			expect(batches).toEqual([values.slice(0, 36), values.slice(36, 72)])
		);

		const second = await twitchUserPage('ids', values, 2);
		expect(second.list.map(({ id }) => id)).toEqual(found.slice(18, 36));
		expect(second.total).toBe(80 - 12);
		// 60 users found already cover page 3
		expect(batches).toHaveLength(2);

		await twitchUserPage('ids', values, 3);
		await vi.waitFor(() => expect(batches[2]).toEqual(values.slice(72)));
	});

	it('refuses pages far past the ones built, and builds them in steps', async () => {
		const { batches } = mockSources();
		const values = Array.from({ length: 1000 }, (_, i) => String(i + 5001));

		await expect(twitchUserPage('ids', values, 30)).rejects.toMatchObject({ status: 400 });
		expect(batches).toHaveLength(8);

		const page = await twitchUserPage('ids', values, 30);
		expect(page.list.map(({ id }) => id)).toEqual(values.slice(522, 540));
	});

	it.each(['0', '-1', '1.5', '1000000'])('rejects page %s', (page) => {
		expect(() => badgeUsers('ffz', '2', new URLSearchParams({ page }))).toThrow();
	});

	it('rejects count-only providers', () => {
		expect(() => badgeUsers('twitch', 'vip', new URLSearchParams())).toThrow();
	});

	it.each([
		['7tv', 128, 'tab'],
		['ffz', 145, 'tab'],
		['bttv', 6, 'tab'],
		['bttv', undefined, null],
		['ffz', 0, null],
		['twitch', 100, 'count'],
		['twitch', 0, 'count'],
		['twitch', null, null]
	] as const)('shows the correct user UI for %s with %s uses', (provider, uses, expected) => {
		expect(badgeUserDisplay(uses, !!getServerProvider(provider)?.badgeUsers)).toBe(expected);
	});
});
