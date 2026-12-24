import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { getTwitchEmote } from '#lib/providers/twitch/emotes.server.ts';
import { get7TVChannels } from '#lib/providers/7tv/emotes.server.ts';
import { isGlobalSet } from '#lib/server/emotes/fetchGlobals.ts';
import { fetchEmote } from '#lib/server/emotes/fetchEmote.ts';
import { requestJson } from '#lib/server/http.ts';

vi.mock('#lib/server/logger.ts', () => ({
	log: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}));
vi.mock('#lib/server/redis.ts', () => ({ getRedis: () => null }));

type Reply = { status?: number; body?: unknown } | Response | Error;

/** Stubs fetch with one reply per host, in the order the requests arrive */
function responses(replies: Record<string, Reply[]>) {
	const fetch = vi.fn(async (input: string | URL) => {
		const { host } = new URL(input);
		const reply = replies[host]?.shift();
		if (!reply) throw new Error(`Unexpected request to ${host}`);
		if (reply instanceof Error) throw reply;
		if (reply instanceof Response) return reply;

		return new Response(JSON.stringify(reply.body ?? null), {
			status: reply.status ?? 200,
			headers: { 'Content-Type': 'application/json' }
		});
	});

	vi.stubGlobal('fetch', fetch);
	return fetch;
}

const context = { global: null, origins: [] };

const kappa = {
	emoteID: '25',
	emoteCode: 'Kappa',
	emoteSetID: '0',
	emoteAssetType: 'STATIC',
	emoteState: 'ACTIVE',
	emoteType: 'GLOBALS'
};

beforeEach(() => {
	vi.unstubAllGlobals();
});

afterEach(() => {
	vi.unstubAllGlobals();
});

describe('requestJson', () => {
	it('shares identical concurrent reads', async () => {
		const fetch = responses({ 'example.com': [{ body: { ok: true } }] });

		const [first, second] = await Promise.all([
			requestJson('[Test] A', 'https://example.com/data'),
			requestJson('[Test] B', 'https://example.com/data')
		]);

		expect(first).toEqual({ ok: true });
		expect(second).toEqual({ ok: true });
		expect(fetch).toHaveBeenCalledTimes(1);
	});

	it('reports failures with the status of the upstream', async () => {
		responses({ 'example.com': [{ status: 404 }, { status: 500 }] });

		await expect(requestJson('[Test]', 'https://example.com/a')).rejects.toMatchObject({
			source: '[Test]',
			status: 404
		});
		await expect(requestJson('[Test]', 'https://example.com/b')).rejects.toMatchObject({
			status: 500
		});
	});

	it('turns a body that is not JSON into a 502', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => new Response('<html>', { status: 200 }))
		);

		await expect(requestJson('[Test]', 'https://example.com/c')).rejects.toMatchObject({
			status: 502
		});
	});
});

describe('Twitch emotes', () => {
	const gqlKappa = {
		data: {
			emote: {
				id: '25',
				setID: '0',
				assetType: 'STATIC',
				state: 'ACTIVE',
				text: 'Kappa',
				subscriptionTier: null,
				type: 'GLOBALS',
				owner: null,
				artist: null,
				bitsBadgeTierSummary: null
			}
		}
	};
	const avatar = { data: { user: { profileImageURL: 'https://example.com/twitch.png' } } };

	it('reads an emote from Twitch GraphQL', async () => {
		const fetch = responses({ 'gql.twitch.tv': [{ body: gqlKappa }, { body: avatar }] });
		const emote = await getTwitchEmote('25', context);

		expect(emote).toMatchObject({
			id: '25',
			name: 'Kappa',
			provider: 'twitch',
			setId: '0',
			public: true,
			animated: false,
			owner: { id: '12826', username: 'Twitch', avatar: 'https://example.com/twitch.png' }
		});
		expect(
			fetch.mock.calls.every(([url]) => String(url).startsWith('https://gql.twitch.tv'))
		).toBe(true);
	});

	it.each([
		['an outage', { status: 503 }],
		['an emote it does not know', { body: { data: { emote: null } } }]
	])('falls back to PotatBotat after %s', async (_name, failure) => {
		responses({
			'gql.twitch.tv': [failure as Reply, { body: avatar }],
			'api.potat.app': [{ body: { data: [kappa] } }]
		});

		await expect(getTwitchEmote('25', context)).resolves.toMatchObject({ name: 'Kappa' });
	});

	it('answers 404 when no source knows the emote', async () => {
		responses({
			'gql.twitch.tv': [{ body: { data: { emote: null } } }],
			'api.potat.app': [{ body: { data: [] } }]
		});

		await expect(getTwitchEmote('25', context)).rejects.toMatchObject({ status: 404 });
	});
});

describe('global sets', () => {
	it('links global emotes to the set that holds them', async () => {
		const owner = { name: 'ffz', display_name: 'FFZ', provider: 'twitch', provider_id: '1' };
		const emote = (id: number) => ({ id, name: `Emote${id}`, owner, status: 1 });
		responses({
			'api.frankerfacez.com': [
				{
					body: {
						default_sets: [3, 4],
						sets: {
							3: { emoticons: [emote(9)] },
							4: { emoticons: [emote(10)] },
							5: { emoticons: [emote(11)] }
						}
					}
				},
				{ body: { emote: emote(10) } },
				{ body: { emote: emote(11) } }
			]
		});

		const global = await fetchEmote({ provider: 'ffz', id: '10' });
		expect(global).toMatchObject({ global: true, setId: '4' });
		const other = await fetchEmote({ provider: 'ffz', id: '11' });
		expect(other.global).toBe(false);
		expect(other).not.toHaveProperty('setId');

		expect(await isGlobalSet('4', 'ffz')).toBe(true);
		expect(await isGlobalSet('5', 'ffz')).toBe(false);
	});
});

describe('BetterTTV sets', () => {
	const emote = (id: string) => ({ id, code: `Emote${id}`, imageType: 'png', animated: false });
	const user = { id: 'u1', channelEmotes: [], sharedEmotes: [emote('a')], bots: [] };
	const added = { id: 's1', name: 'Extra', user: 'u1', sharedEmotes: [emote('b')] };

	/** Replies by path, the sets are read at once */
	function bttv(replies: Record<string, unknown>) {
		const fetch = vi.fn(async (input: string | URL) => {
			const path = new URL(input).pathname.replace('/3/', '');
			const body = replies[path];
			return new Response(JSON.stringify(body ?? {}), { status: body ? 200 : 403 });
		});
		vi.stubGlobal('fetch', fetch);
		return fetch;
	}

	async function load(token: string) {
		vi.resetModules();
		const { config } = await import('#lib/server/config.ts');
		config.auth.betterttv = token;
		return import('#lib/providers/bttv/emotes.server.ts');
	}

	const summary = ({
		sets
	}: {
		sets: { id: string; name: string | null; mainSet?: boolean }[];
	}) => sets.map(({ id, name, mainSet }) => [id, name, mainSet]);

	it('lists every set of the channels the token manages', async () => {
		const { getBTTVEmotes } = await load('token');
		const replies = {
			'cached/users/twitch/1': user,
			account: { id: 'me' },
			'account/dashboards': [{ id: 'u1' }],
			'users/u1/emote_sets': [{ id: 's1', name: 'Extra', user: 'u1' }],
			'emote_sets/s1': added
		};

		bttv({ ...replies, 'users/u1': { ...user, primaryEmoteSetId: 'u1' } });
		expect(summary(await getBTTVEmotes('1'))).toEqual([
			['u1', null, true],
			['s1', 'Extra', false]
		]);

		bttv({ ...replies, 'users/u1': { ...user, primaryEmoteSetId: 's1' } });
		expect(summary(await getBTTVEmotes('1'))).toEqual([
			['u1', null, false],
			['s1', 'Extra', true]
		]);

		// The channel still works when they fail
		bttv({ 'cached/users/twitch/1': user });
		expect(summary(await getBTTVEmotes('1'))).toEqual([['u1', null, true]]);
	});

	it('does not ask for sets it can not read', async () => {
		const other = await load('token');
		const fetch = bttv({
			'cached/users/twitch/1': user,
			account: { id: 'me' },
			'account/dashboards': []
		});
		expect(summary(await other.getBTTVEmotes('1'))).toEqual([['u1', null, true]]);
		expect(fetch).toHaveBeenCalledTimes(3);

		const anonymous = await load('');
		const alone = bttv({ 'cached/users/twitch/1': user });
		expect(summary(await anonymous.getBTTVEmotes('1'))).toEqual([['u1', null, true]]);
		expect(alone).toHaveBeenCalledTimes(1);
	});
});

describe('7TV GraphQL', () => {
	it('reports the shared rate limit as 503 instead of a missing emote', async () => {
		responses({
			'7tv.io': [
				{ body: { data: null, errors: [{ extensions: { code: 'RATE_LIMIT_EXCEEDED' } }] } }
			]
		});

		await expect(get7TVChannels('01GAHR2TR0000CE5HK1DBSTTCX')).rejects.toMatchObject({
			status: 503
		});
	});
});
