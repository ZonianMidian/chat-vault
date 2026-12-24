import { twitchUserPage } from '#lib/providers/twitch/users.server.ts';
import { afterEach, describe, expect, it, vi } from 'vitest';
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

function mockSources(
	catalog?: { url: string; body: unknown },
	{ hidden = ['2', '3'], gone = ['3'] } = {}
) {
	const batches: string[][] = [];
	const respond = async (input: string | URL, init?: RequestInit) => {
		if (catalog && String(input) === catalog.url) return Response.json(catalog.body);
		expect(String(input)).toBe('https://gql.twitch.tv/gql');
		const { query, variables } = JSON.parse(String(init?.body));
		if (query.includes('UserLookup')) {
			const values = Object.values<string>(variables);
			const data = Object.fromEntries(
				values.map((value, i) => [`u${i}`, gone.includes(value) ? null : profile(value)])
			);
			return Response.json({ data });
		}
		const values: string[] = variables.values;
		batches.push(values);
		const users = values
			.filter((value) => !hidden.includes(value))
			.map((value) => profile(value));
		return Response.json({ data: { users: users.reverse() } });
	};
	vi.stubGlobal('fetch', vi.fn(respond));
	return { batches };
}

describe('badge users', () => {
	const ids = Array.from({ length: 21 }, (_, i) => String(i + 1));
	const ffz = {
		url: 'https://api.frankerfacez.com/v1/badges/ids',
		body: {
			badges: [{ id: 2, title: 'Bot', urls: { 1: 'https://example.com/bot.png' } }],
			users: { 2: [...ids.map(Number), 1], 3: [22] }
		}
	};

	it('paginates the users of a badge without the missing ones, and caches them', async () => {
		const { batches } = mockSources(ffz);
		const page = (n: number) => badgeUsers('ffz', '2', new URLSearchParams(`page=${n}`));
		const found = ids.filter((id) => id !== '3');

		expect((await page(1)).list.map(({ id }) => id)).toEqual(found.slice(0, 18));
		const second = await page(2);
		expect(second.total).toBe(20);
		expect(second.list.map(({ id }) => id)).toEqual(found.slice(18));
		expect(await page(2)).toEqual(second);
		expect(await page(3)).toEqual({ total: 20, list: [] });
		expect(batches).toEqual([ids]);
	});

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

	it.each(['0', '1.5', '1000000'])('rejects page %s', (page) => {
		expect(() => badgeUsers('ffz', '2', new URLSearchParams({ page }))).toThrow();
	});
});
