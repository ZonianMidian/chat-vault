import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { getTwitchEmote } from '#lib/providers/twitch/emotes.server.ts';
import { get7TVChannels } from '#lib/providers/7tv/emotes.server.ts';
import { ProviderError, requestJson } from '#lib/server/http.ts';

vi.mock('#lib/server/logger.ts', () => ({
	log: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}));

type Reply = { status?: number; body?: unknown } | Error;

/** Stubs fetch with one reply per host, in the order the requests arrive */
function responses(replies: Record<string, Reply[]>) {
	const fetch = vi.fn(async (input: string | URL) => {
		const { host } = new URL(input);
		const reply = replies[host]?.shift();
		if (!reply) throw new Error(`Unexpected request to ${host}`);
		if (reply instanceof Error) throw reply;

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

	it('maps the tier and the owner of a subscriber emote', async () => {
		const emote = {
			...gqlKappa.data.emote,
			id: 'emotesv2_1',
			setID: '300',
			type: 'SUBSCRIPTIONS',
			subscriptionTier: 'TIER_2',
			owner: {
				id: '1',
				login: 'streamer',
				displayName: 'Streamer',
				profileImageURL: 'https://example.com/streamer.png'
			}
		};
		responses({ 'gql.twitch.tv': [{ body: { data: { emote } } }] });

		await expect(getTwitchEmote('emotesv2_1', context)).resolves.toMatchObject({
			tier: 2,
			owner: { id: '1', username: 'Streamer', avatar: 'https://example.com/streamer.png' },
			source: 'https://twitch.tv/subs/Streamer'
		});
	});

	it.each([
		['an outage', { status: 503 }],
		['a network error', new TypeError('fetch failed')],
		['a query error', { body: { errors: [{ message: 'failed' }] } }],
		['an emote it does not know', { body: { data: { emote: null } } }],
		[
			'an emote without a name',
			{ body: { data: { emote: { ...gqlKappa.data.emote, text: '' } } } }
		]
	])('falls back to PotatBotat after %s', async (_name, failure) => {
		responses({
			'gql.twitch.tv': [failure as Reply, { body: avatar }],
			'api.potat.app': [{ body: { data: [kappa] } }]
		});

		await expect(getTwitchEmote('25', context)).resolves.toMatchObject({ name: 'Kappa' });
	});

	it('keeps the Twitch error when PotatBotat fails too', async () => {
		responses({ 'gql.twitch.tv': [{ status: 500 }], 'api.potat.app': [{ status: 404 }] });

		const error = await getTwitchEmote('25', context).catch((err) => err);
		expect(error).toBeInstanceOf(ProviderError);
		expect(error.status).toBe(500);
	});

	it('answers 404 when no source knows the emote', async () => {
		responses({
			'gql.twitch.tv': [{ body: { data: { emote: null } } }],
			'api.potat.app': [{ body: { data: [] } }]
		});

		await expect(getTwitchEmote('25', context)).rejects.toMatchObject({ status: 404 });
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

	it('still answers 404 for other GraphQL errors', async () => {
		responses({ '7tv.io': [{ body: { data: null, errors: [{ message: 'not found' }] } }] });

		await expect(get7TVChannels('missing')).rejects.toMatchObject({ status: 404 });
	});
});
