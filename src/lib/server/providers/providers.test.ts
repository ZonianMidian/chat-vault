import { get7TVGlobalBadges, badgeTitle, badgeText } from '#lib/providers/7tv/badges.server.ts';
import { getTwitchGlobalBadges, getTwitchBadge } from '#lib/providers/twitch/badges.server.ts';
import { getYouTubeEmote, getYouTubeBadge } from '#lib/providers/youtube/emotes.server.ts';
import { getKickGlobalEmotes, getKickEmote } from '#lib/providers/kick/emotes.server.ts';
import { getKickGlobalBadges, getKickBadge } from '#lib/providers/kick/badges.server.ts';
import { videoDetails, findStream } from '#lib/providers/youtube/stream.server.ts';
import { toEmoteList, toBadgeList } from '#lib/providers/youtube/perks.server.ts';
import { resolveBadge, fetchBadge } from '#lib/server/badges/fetchBadge.ts';
import { getBTTVGlobalBadges } from '#lib/providers/bttv/badges.server.ts';
import { getImageSizes, imageRules, cdnImage } from '#lib/utils/images.ts';
import { defaultEmoteSearch, supportsSearch } from '#lib/emotes/search.ts';
import { availableDimensions, applyFilters } from '#lib/utils/filters.ts';
import { getFFZGlobalBadges } from '#lib/providers/ffz/badges.server.ts';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { getTwitchEmote } from '#lib/providers/twitch/emotes.server.ts';
import { getKickChannel } from '#lib/providers/kick/channel.server.ts';
import { withImageMotion, withPaintMotion } from '../metadata/files';
import { get7TVChannels } from '#lib/providers/7tv/emotes.server.ts';
import { largestImage, badgeSchema, itemPath } from '#lib/seo.ts';
import { ProviderError, requestJson } from '#lib/server/http.ts';
import { USAGE_DEADLINE, LateUsage } from '../metadata/usage';
import { createTranslator, loadAllLocales } from '../i18n';
import { fetchGlobalEmotes } from '../emotes/fetchGlobals';
import jiltv from '#lib/providers/jiltv/index.server.ts';
import { fetchChannels } from '../emotes/fetchChannels';
import { emoteSearch } from '#lib/server/api/search.ts';
import { searchEmotes } from '../emotes/searchEmotes';
import { globalBadgeById } from './globalBadge';
import { getServerProvider } from './index';
import { peek } from '../cache';
import { log } from '../logger';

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

	it('only caches successful StreamDatabase records for global emotes', async () => {
		const fetch = responses({
			'gql.twitch.tv': [{ body: gqlKappa }, { body: avatar }],
			'api.streamdatabase.com': [
				{ status: 404 },
				{ body: { data: null } },
				{ status: 503 },
				{
					body: {
						data: {
							_id: 'record',
							history: [{ type: 'added', timestamp: '2025-01-01T00:00:00Z' }]
						}
					}
				},
				{ body: { data: [] } }
			]
		});
		const item = await getTwitchEmote('25', context);
		const lookup = getServerProvider('twitch')!.extras!.emote!;
		const key = 'provider:twitch:extras.emote:25';
		for (let i = 0; i < 2; i++) {
			expect(await lookup(item, item.id)).toBeNull();
			expect(await peek(key)).toBeNull();
		}
		expect(log.warn).not.toHaveBeenCalledWith('Cache', expect.stringContaining(key));
		await expect(lookup(item, item.id)).rejects.toMatchObject({ status: 503 });
		expect(await peek(key)).toBeNull();
		const result = await lookup(item, item.id);
		expect(result?.createdAt).toEqual(new Date('2025-01-01T00:00:00Z'));
		expect(await peek(key)).toEqual(result);
		expect(await lookup(item, item.id)).toEqual(result);
		expect(
			await lookup(
				{
					...item,
					global: false,
					owner: { id: '300', username: 'Streamer', platform: 'twitch', source: '' }
				},
				item.id
			)
		).toBeNull();
		expect(
			fetch.mock.calls.filter(
				([url]) => String(url) === 'https://api.streamdatabase.com/twitch/global-emotes/25'
			)
		).toHaveLength(4);
	});

	it('skips normal channel badges and routes global and campaign badges to their collections', async () => {
		const lookup = getServerProvider('twitch')!.extras!.badge!;
		const badge = {
			id: 'subscriber',
			version: '1/100',
			provider: 'twitch',
			owner: { username: 'Streamer', platform: 'twitch', source: '' },
			global: false,
			images: [],
			name: 'Badge',
			description: null,
			related: { list: [], total: 0 },
			setId: null,
			source: null,
			createdAt: null
		};
		const fetch = responses({ 'api.streamdatabase.com': [{ status: 404 }, { status: 404 }] });
		expect(await lookup(badge, 'subscriber/1')).toBeNull();
		expect(await peek('provider:twitch:extras.badge:subscriber:1/100')).toBeNull();
		expect(fetch).not.toHaveBeenCalled();
		await lookup({ ...badge, id: 'ariatopia' }, 'ariatopia/1');
		await lookup({ ...badge, global: true, id: 'vip', version: '1' }, 'vip/1');
		expect(fetch.mock.calls.map(([url]) => String(url))).toEqual([
			'https://api.streamdatabase.com/twitch/channel-badges/streamer/ariatopia/1',
			'https://api.streamdatabase.com/twitch/global-badges/vip/1'
		]);
		expect(await peek('provider:twitch:extras.badge:ariatopia:1/100')).toBeNull();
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
		const fetch = responses({ 'gql.twitch.tv': [{ body: { data: { emote } } }] });
		const result = await getTwitchEmote('emotesv2_1', context);
		expect(result).toMatchObject({
			tier: 2,
			owner: { id: '1', username: 'Streamer', avatar: 'https://example.com/streamer.png' },
			source: 'https://twitch.tv/subs/Streamer'
		});
		const key = 'provider:twitch:extras.emote:emotesv2_1';
		const extras = getServerProvider('twitch')!.extras!.emote!;
		expect(await extras(result, result.id)).toBeNull();
		expect(await peek(key)).toBeNull();
		expect(log.warn).not.toHaveBeenCalledWith('Cache', expect.stringContaining(key));
		expect(fetch).toHaveBeenCalledTimes(1);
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

	it('cuts pages from requests of 100 channels without shifting them', async () => {
		const user = (n: number) => ({
			id: n === 95 ? '00000000000000000000000000' : `u${n}`,
			mainConnection: {
				platform: 'TWITCH',
				platformId: String(n),
				platformUsername: `user${n}`,
				platformDisplayName: `user${n}`,
				platformAvatarUrl: null
			},
			connections: []
		});
		const requested: number[] = [];
		vi.stubGlobal(
			'fetch',
			vi.fn(async (_input: string | URL, init?: RequestInit) => {
				const { variables } = JSON.parse(String(init?.body));
				expect(variables.perPage).toBe(100);
				requested.push(variables.page);
				const items = Array.from({ length: 100 }, (_, i) =>
					user((variables.page - 1) * 100 + i)
				);
				return Response.json({
					data: { emotes: { emote: { channels: { totalCount: 5000, items } } } }
				});
			})
		);
		const id = '01GAHR2TR0000CE5HK1DBSTTCY';
		const range = (from: number, to: number) =>
			Array.from({ length: to - from }, (_, i) => String(from + i));
		const ids = async (page: number) => (await get7TVChannels(id, page)).list.map((c) => c.id);

		expect(await ids(1)).toEqual(range(0, 18));
		expect(await ids(6)).toEqual(range(90, 108).filter((n) => n !== '95'));
		expect(await ids(7)).toEqual(range(108, 126));
		expect(await ids(55)).toEqual(range(972, 990));
		expect(requested).toEqual([1, 2, 10]);

		await expect(fetchChannels('7tv', id, 56, null)).rejects.toMatchObject({ status: 400 });
	});
});

describe('JilTV', () => {
	const id = '01M9TVMJ13F7RRWEWBBK65G930';
	const host = `https://cdn.jiltv.app/emotes/${id}/2`;
	const createdAt = '2026-12-14T18:04:32.596Z';
	const avatar = 'https://static-cdn.jtvnw.net/jtv_user_pictures/profile_image-300x300.png';
	const owner = {
		id: 'owner',
		username: 'user',
		displayName: 'User',
		avatarUrl: 'https://cdn.jiltv.app/avatars/owner/card.webp',
		connections: [
			{
				primary: true,
				platform: 'TWITCH',
				platformId: '123',
				login: 'user',
				displayName: 'User',
				avatarUrl: avatar
			}
		]
	};
	const entry = {
		id,
		name: 'Wave',
		host,
		nsfw: false,
		animated: true,
		zeroWidth: true,
		emote: { owner, listed: true, createdAt }
	};
	const set = { id: 'set', name: "User's Emotes", owner, tags: [], emotes: [entry] };
	const reply = (data: unknown) => ({ body: { data } });
	const variables = (index = 0) => {
		const body = vi.mocked(globalThis.fetch).mock.calls[index][1]?.body;
		return JSON.parse(String(body)).variables;
	};

	it('credits the creator or first designer and lists all other badge designers as artists', async () => {
		const i18n = createTranslator('en');
		const designer = {
			...owner,
			id: 'designer',
			connections: [
				{
					...owner.connections[0],
					platform: 'KICK',
					platformId: '456',
					login: 'art',
					displayName: 'Art',
					avatarUrl: 'https://files.kick.com/art.webp'
				}
			]
		};
		const twitch = { platform: 'twitch', id: '123', username: 'User', avatar };
		const kick = {
			platform: 'kick',
			id: '456',
			username: 'Art',
			avatar: 'https://files.kick.com/art.webp'
		};
		const badge = {
			id,
			name: 'Badge',
			imageUrl: 'https://cdn.jiltv.app/badges/abc-128.png',
			description: null,
			ownerCount: 0,
			createdAt,
			creator: null,
			designers: []
		};
		const fetch = responses({
			'api.jiltv.app': [
				reply({
					badges: [
						badge,
						{
							...badge,
							id: 'other',
							creator: owner,
							designers: [designer, { ...owner }],
							ownerCount: 34
						},
						{ ...badge, id: 'fallback', designers: [designer, owner] },
						{
							...badge,
							id: 'multiple',
							creator: { ...owner, id: 'unlinked', connections: [] },
							designers: [designer, owner]
						}
					]
				})
			],
			'cdn.jiltv.app': [new Response(Buffer.from('89504e470d0a1a0a0000000049444154', 'hex'))]
		});
		const globals = await withImageMotion(await jiltv.globalBadges());
		const queries = fetch.mock.calls.filter(
			([input]) => new URL(input).host === 'api.jiltv.app'
		);
		expect(queries).toHaveLength(1);
		expect(String(vi.mocked(globalThis.fetch).mock.calls[0][1]?.body)).toContain('designers');
		expect(globals[0]).toMatchObject({
			id,
			provider: 'jiltv',
			title: 'Badge',
			version: '',
			image: badge.imageUrl,
			animated: false,
			uses: 0,
			createdAt
		});
		expect(getImageSizes('badge', 'jiltv').map(({ width }) => width)).toEqual([
			18, 36, 72, 128
		]);
		await expect(jiltv.badge(id, { globals, i18n })).resolves.toMatchObject({
			owner: null,
			artists: [],
			images: Array(4).fill(badge.imageUrl),
			uses: 0
		});
		await expect(jiltv.badge('other', { globals, i18n })).resolves.toMatchObject({
			owner: twitch,
			artists: [kick],
			uses: 34
		});
		expect(globals[2]).toMatchObject({ creator: kick, artists: [twitch] });
		await expect(jiltv.badge('fallback', { globals, i18n })).resolves.toMatchObject({
			owner: kick,
			artists: [twitch]
		});
		await expect(jiltv.badge('multiple', { globals, i18n })).resolves.toMatchObject({
			owner: { platform: 'jiltv', id: 'unlinked', avatar: owner.avatarUrl },
			artists: [kick, twitch]
		});
		await expect(jiltv.badge('missing', { globals, i18n })).rejects.toMatchObject({
			status: 404
		});
	});

	const webp = (flags: number) => {
		const bytes = Buffer.alloc(21);
		bytes.write('RIFF');
		bytes.write('WEBPVP8X', 8);
		bytes[20] = flags;
		return new Response(bytes, { status: 206 });
	};

	it('paints names with the texture, stroke and shadows and credits the designers', async () => {
		const hash = 'a'.repeat(64);
		const paint = {
			id,
			name: 'Paint',
			description: null,
			assetBase: 'https://cdn.jiltv.app',
			ownerCount: 2,
			createdAt,
			creator: null,
			designers: [owner],
			data: {
				texture: hash,
				fallback: '#ff44a8ff',
				mapping: { mode: 'tile' },
				stroke: { color: '#4a0028a0', width: 0.5 },
				shadows: [{ x: 0, y: 0, blur: 4, color: '#ff1a8fd0' }]
			}
		};
		responses({
			'api.jiltv.app': [
				reply({
					paints: [
						paint,
						{
							...paint,
							id: 'still',
							data: { ...paint.data, texture: undefined, still: 0, stroke: null }
						},
						{ ...paint, id: 'static', data: { ...paint.data, texture: 'b'.repeat(64) } }
					]
				})
			],
			'cdn.jiltv.app': [webp(2), webp(0)]
		});
		const catalog = await jiltv.globalPaints();
		expect(vi.mocked(fetch)).toHaveBeenCalledTimes(1);
		await expect(jiltv.paint(id, { globals: catalog })).resolves.toMatchObject({
			animated: true
		});
		expect(vi.mocked(fetch)).toHaveBeenCalledTimes(2);
		const globals = await withPaintMotion(catalog);
		expect(globals[0]).toMatchObject({
			provider: 'jiltv',
			title: 'Paint',
			animated: true,
			uses: 2,
			creator: { platform: 'twitch', id: '123' },
			artists: [],
			style: {
				image: `url("https://cdn.jiltv.app/paints/${hash}.webp")`,
				repeat: 'x',
				filter: expect.stringMatching(
					/^drop-shadow\(#4a0028a0 0\.5px 0px 0px\).* drop-shadow\(#ff1a8fd0 0px 0px 4px\)$/
				)
			}
		});
		expect(globals[1]).toMatchObject({
			animated: false,
			style: { image: 'linear-gradient(#ff44a8ff, #ff44a8ff)', filter: expect.any(String) }
		});
		expect(globals[2]).toMatchObject({ id: 'static', animated: false });
		await expect(jiltv.paint(id, { globals })).resolves.toMatchObject({
			name: 'Paint',
			owner: { platform: 'twitch', id: '123' },
			uses: 2
		});
		await expect(jiltv.paint('missing', { globals })).rejects.toMatchObject({ status: 404 });
	});

	it('flattens global sets and loads the current version at all four scales', async () => {
		responses({
			'api.jiltv.app': [
				reply({ globalEmoteSets: [{ emotes: [] }, set] }),
				reply({
					emote: {
						...entry,
						...entry.emote,
						animated: false,
						tags: ['hello'],
						private: false,
						channelCount: 3,
						attributions: [{ role: 'ARTIST', user: owner }]
					}
				})
			]
		});
		const globals = await jiltv.globalEmotes();
		expect(globals).toMatchObject([
			{
				id,
				name: 'Wave',
				owner: 'User',
				zero_width: true,
				animated: true,
				approved: true,
				image: `${host}/4x.webp`,
				createdAt
			}
		]);
		const emote = await jiltv.emote(id, { ...context, global: globals[0] });
		expect(emote).toMatchObject({
			global: true,
			type: 'GLOBALS',
			approved: true,
			animated: false,
			owner: { username: 'User', avatar },
			artist: { username: 'User', avatar },
			channels: { total: 3 },
			images: [1, 2, 3, 4].map((scale) => `${host}/${scale}x.webp`)
		});
	});

	it('shares all profile sets with usage and selects the active Twitch set by ID', async () => {
		const fetch = responses({
			'api.jiltv.app': [
				reply({
					channelByPlatform: {
						activeSet: { id: set.id },
						owner: {
							emoteSets: [
								{ ...set, id: 'empty', name: 'Empty', emotes: [] },
								{ ...set, emotes: [{ ...entry, nsfw: true }] }
							]
						}
					}
				}),
				reply({ emoteSetUsage: { entries: [{ emoteId: id, count: 12 }] } })
			]
		});
		const [channel, usage] = await Promise.all([
			jiltv.channelEmotes.twitch('123'),
			jiltv.usage.channel('123')
		]);
		expect(fetch).toHaveBeenCalledTimes(2);
		expect(variables()).toEqual({ platform: 'TWITCH', id: '123' });
		expect(variables(1)).toEqual({ id: 'set' });
		expect(channel.sets).toMatchObject([
			{ id: 'empty', name: 'Empty', mainSet: false, emotes: [] },
			{
				id: 'set',
				mainSet: true,
				name: null,
				owner: { id: '123', avatar },
				emotes: [{ name: 'Wave', zero_width: true, approved: false }]
			}
		]);
		expect(usage).toEqual({ [id]: 12 });
	});

	it('keeps inactive sets and includes an active set missing from the profile', async () => {
		const profile = { emoteSets: [set] };
		responses({
			'api.jiltv.app': [
				reply({ channelByPlatform: { activeSet: null, owner: profile } }),
				reply({ channelByPlatform: { activeSet: { id: 'other' }, owner: profile } }),
				reply({ emoteSet: { ...set, id: 'other' } })
			]
		});
		await expect(jiltv.channelEmotes.kick('123')).resolves.toMatchObject({
			sets: [{ id: 'set', mainSet: false }]
		});
		await expect(jiltv.channelEmotes.youtube('UCabc')).resolves.toMatchObject({
			sets: [
				{ id: 'set', mainSet: false },
				{ id: 'other', mainSet: true }
			]
		});
	});

	it('flags listed NSFW emotes for blur in sets, globals, details and direct ID searches', async () => {
		const sensitive = { ...entry, nsfw: true };
		const data = reply({
			emoteSet: { ...set, emotes: [sensitive] },
			globalEmoteSets: [{ emotes: [sensitive] }],
			searchEmotes: { nodes: [], total: 0 },
			emote: {
				...sensitive,
				...entry.emote,
				tags: [],
				private: false,
				channelCount: 1,
				attributions: []
			}
		});
		responses({
			'api.jiltv.app': Array(6).fill(data),
			'api.lurkology.com': [{ body: { trending: [] } }]
		});
		const hidden = { id, approved: false, image: `${host}/4x.webp` };
		await expect(jiltv.set(set.id)).resolves.toMatchObject({ emotes: [hidden] });
		await expect(jiltv.globalEmotes()).resolves.toMatchObject([hidden]);
		await expect(jiltv.emote(id, context)).resolves.toMatchObject({ approved: false });
		await expect(searchEmotes({ query: id, providers: ['jiltv'] })).resolves.toMatchObject({
			emotes: [hidden]
		});
	});

	it('uses the exact channel connection in one request, falling back only for missing avatars', async () => {
		const twitch = owner.connections[0];
		const youtube = {
			...twitch,
			platform: 'YOUTUBE',
			platformId: 'UCabc',
			login: '',
			displayName: 'Video Channel',
			avatarUrl: 'https://yt3.ggpht.com/video'
		};
		const profile = {
			...owner,
			username: 'custom',
			connections: [
				youtube,
				{ ...twitch, platformId: '999', avatarUrl: null },
				{ ...twitch, primary: false }
			]
		};
		const channels = [twitch, youtube, { ...twitch, platformId: '999' }].map(
			({ platform, platformId }) => ({
				platform,
				platformId,
				displayName: 'Old',
				owner: profile
			})
		);
		const fetch = responses({
			'api.jiltv.app': [reply({ emote: { channelCount: channels.length, channels } })]
		});
		await expect(jiltv.emoteChannels(id, 1)).resolves.toMatchObject({
			list: [
				{ platform: 'twitch', id: '123', username: 'User', avatar },
				{
					platform: 'youtube',
					id: 'UCabc',
					username: 'Video Channel',
					avatar: youtube.avatarUrl
				},
				{ platform: 'twitch', id: '999', username: 'User', avatar: owner.avatarUrl }
			]
		});
		expect(fetch).toHaveBeenCalledTimes(1);
		const body = vi.mocked(globalThis.fetch).mock.calls[0][1]?.body;
		expect(JSON.parse(String(body)).query).toMatch(/connections\s*\{[^}]*avatarUrl/);
	});

	it('slices channel prefixes into pages of 18 without skipping entries after unsupported platforms', async () => {
		const channels = Array.from({ length: 19 }, (_, index) => ({
			platformId: String(index),
			displayName: 'User',
			platform: index === 0 ? 'TIKTOK' : 'TWITCH',
			owner
		}));
		responses({
			'api.jiltv.app': [
				reply({ emote: { channelCount: 19, channels: channels.slice(0, 18) } }),
				reply({ emote: { channelCount: 19, channels } })
			]
		});
		const page1 = await jiltv.emoteChannels(id, 1);
		expect(page1.total).toBe(19);
		expect(page1.list).toHaveLength(17);
		expect(page1.list[0]).toMatchObject({ id: '1', platform: 'twitch', username: 'User' });
		await expect(jiltv.emoteChannels(id, 2)).resolves.toMatchObject({
			total: 19,
			list: [{ id: '18', platform: 'twitch', username: 'User' }]
		});
	});

	it('applies search filters and advances offsets when the upstream total is unknown', async () => {
		responses({
			'api.jiltv.app': [
				reply({
					searchEmotes: {
						total: -1,
						nodes: [
							{ ...entry, nsfw: true, emote: { ...entry.emote, channelCount: 5 } }
						]
					}
				}),
				reply({ searchEmotes: { total: 2, nodes: [entry] } })
			]
		});
		const { options } = emoteSearch(
			new URL(
				'https://example.com/api/emote/search?q=Wave&providers=jiltv&format=animated&zero_width=1&exact=1&sort=date-desc'
			)
		);
		expect(supportsSearch('jiltv', options)).toBe(true);
		expect(supportsSearch('jiltv', { ...options, personal: true })).toBe(false);
		const page = await jiltv.searchEmotes(options, { cursor: null, count: 1 });
		expect(page).toMatchObject({
			next: '1',
			emotes: [{ provider: 'jiltv', channelCount: 5, animated: true, approved: false }]
		});
		expect(variables()).toEqual({
			query: 'Wave',
			page: 1,
			perPage: 1,
			sort: 'NEWEST',
			filter: { exactMatch: true, animated: true, zeroWidth: true }
		});
		await expect(
			jiltv.searchEmotes(options, { cursor: page.next, count: 1 })
		).resolves.toMatchObject({ next: null });
		expect(variables(1)).toMatchObject({ page: 2 });
	});

	it('skips personal searches even when a JilTV ID is pasted directly', async () => {
		const fetch = responses({});
		await expect(
			searchEmotes({ query: id, providers: ['jiltv'], personal: true })
		).resolves.toMatchObject({
			emotes: [],
			skipped: ['jiltv'],
			failed: [],
			next: null
		});
		expect(fetch).not.toHaveBeenCalled();
	});

	it('respects the 100-page search ceiling and keeps animated emotes WebP', async () => {
		const pageItems = Array.from({ length: 10 }, (_, index) => ({
			...entry,
			id: `01M9TVMJ13F7RRWEWBBK65G93${index}`,
			animated: true
		}));
		const fetch = responses({
			'api.jiltv.app': [
				reply({ searchEmotes: { total: 5000, page: 100, nodes: pageItems } }),
				reply({ searchEmotes: { total: 5000, page: 100, nodes: pageItems } }),
				reply({ searchEmotes: { total: 10, page: 1, nodes: [entry] } })
			]
		});
		const atCap = await jiltv.searchEmotes(defaultEmoteSearch, { cursor: '990', count: 10 });
		expect(atCap.next).toBeNull();
		expect(atCap.emotes[0].image).toBe(`${host}/4x.webp`);

		// A range straddling page 100 and 101 must not fetch page 101 (which JilTV clamps to 100).
		const straddle = await jiltv.searchEmotes(defaultEmoteSearch, { cursor: '996', count: 10 });
		expect(straddle.next).toBeNull();
		expect(straddle.emotes).toHaveLength(4);
		expect(fetch).toHaveBeenCalledTimes(2);

		// Cursors past page 100 short-circuit with no upstream call.
		await expect(
			jiltv.searchEmotes(defaultEmoteSearch, { cursor: '1000', count: 10 })
		).resolves.toEqual({ emotes: [], next: null });
		expect(fetch).toHaveBeenCalledTimes(2);

		// name-desc falls back to relevance/trending because JilTV NAME sort is ascending only.
		await jiltv.searchEmotes(
			{ ...defaultEmoteSearch, query: 'Wave', sort: 'name-desc' },
			{ cursor: null, count: 10 }
		);
		expect(variables(2)).toMatchObject({ sort: 'RELEVANCE' });

		const proxy = new URL(cdnImage(atCap.emotes[0].image));
		expect(proxy.searchParams.get('output')).toBe('webp');
	});

	it('filters unsupported channel platforms and falls back across user connections', async () => {
		const ytOwner = {
			id: 'yt-owner',
			username: 'jiltvname',
			displayName: 'JilTV Name',
			avatarUrl: null,
			connections: [
				{
					primary: true,
					platform: 'TIKTOK',
					platformId: 'tt-1',
					login: 'tt',
					displayName: 'TT'
				},
				{
					primary: false,
					platform: 'YOUTUBE',
					platformId: 'UCabc',
					login: '',
					displayName: 'YouTube Channel'
				}
			]
		};
		responses({
			'api.jiltv.app': [
				reply({
					emote: {
						channelCount: 2,
						channels: [
							{ platform: 'TIKTOK', platformId: 'tt-1', displayName: 'TT', owner },
							{
								platform: 'YOUTUBE',
								platformId: 'UCabc',
								displayName: 'YouTube Channel',
								owner: ytOwner
							}
						]
					}
				}),
				reply({
					emote: {
						...entry,
						...entry.emote,
						owner: ytOwner,
						tags: [],
						private: false,
						channelCount: 0,
						attributions: []
					}
				})
			]
		});
		await expect(jiltv.emoteChannels(id, 1)).resolves.toMatchObject({
			total: 2,
			list: [{ id: 'UCabc', platform: 'youtube', username: 'YouTube Channel' }]
		});
		await expect(jiltv.emote(id, context)).resolves.toMatchObject({
			owner: { id: 'UCabc', platform: 'youtube', username: 'YouTube Channel' }
		});
	});

	it('distinguishes missing channels, missing emotes, malformed data and rate limits', async () => {
		responses({
			'api.jiltv.app': [
				reply({ channelByPlatform: null }),
				reply({ emote: null }),
				{
					body: {
						errors: [{ extensions: { code: 'invalid_id' } }],
						data: { emote: null }
					}
				},
				{ body: { errors: [{ extensions: { code: 'COMPLEXITY_LIMIT_EXCEEDED' } }] } },
				reply({
					globalEmoteSets: [{ emotes: [{ ...entry, host: 'https://example.org' }] }]
				}),
				reply({
					badges: [
						{
							id,
							name: 'Invalid',
							imageUrl: 'https://example.org/badge.webp',
							ownerCount: 10
						}
					]
				}),
				reply({ searchEmotes: { nodes: null, total: 0 } }),
				{ body: { errors: [{ extensions: { code: 'rate_limited' } }] } },
				{ status: 429 }
			]
		});
		await expect(jiltv.channelEmotes.youtube('UCabc')).rejects.toMatchObject({ status: 404 });
		await expect(jiltv.emote(id, context)).rejects.toMatchObject({ status: 404 });
		await expect(jiltv.emote('bad', context)).rejects.toMatchObject({ status: 404 });
		await expect(jiltv.globalEmotes()).rejects.toMatchObject({ status: 502 });
		await expect(jiltv.globalEmotes()).rejects.toMatchObject({ status: 502 });
		await expect(jiltv.globalBadges()).rejects.toMatchObject({ status: 502 });
		await expect(
			jiltv.searchEmotes(defaultEmoteSearch, { cursor: null, count: 25 })
		).rejects.toMatchObject({ status: 502 });
		await expect(jiltv.globalEmotes()).rejects.toMatchObject({ status: 503 });
		await expect(jiltv.globalEmotes()).rejects.toMatchObject({ status: 503 });
	});
});

describe('global badges', () => {
	const i18n = createTranslator('es');
	const id = '01H85D5AM800020G66EN3RFP9A';
	const base = `https://cdn.7tv.app/badge/${id}/`;
	const file = (scale: number, frameCount: number, suffix = '.webp') => ({
		scale,
		frameCount,
		url: `${base}${scale}x${suffix}`
	});
	const moving = {
		id,
		name: 'Dino',
		description: 'A dinosaur',
		tags: ['dino'],
		images: [
			file(4, 1, '_static.webp'),
			file(4, 10),
			file(3, 10),
			file(1, 10),
			file(2, 10),
			file(4, 10, '.avif')
		]
	};
	const stv = (badges: unknown[]) => ({ body: { data: { badges: { badges } } } });
	const svg = 'https://cdn.betterttv.net/badges/developer.svg';
	const member = { providerId: '1', badge: { type: 1, description: 'NightDev Developer', svg } };

	beforeEach(loadAllLocales);

	it('preserves the wearer count for Twitch set/version and image UUID lookups', async () => {
		const uuid = 'bca0f353-1293-4a9a-adac-8e17fdf9b5b3';
		const global = {
			id: 'proto-man',
			version: '1',
			title: 'Proto Man',
			provider: 'twitch',
			description: null,
			image: `https://static-cdn.jtvnw.net/badges/v1/${uuid}/3`,
			uses: 2037
		};
		responses({
			'static-cdn.jtvnw.net': [new Response(null)],
			'gql.twitch.tv': [
				{ body: { data: { user: { profileImageURL: 'https://example.com/twitch.png' } } } }
			]
		});
		for (const key of ['proto-man/1', uuid]) {
			await expect(getTwitchBadge(key, { i18n, globals: [global] })).resolves.toMatchObject({
				global: true,
				uses: 2037
			});
		}
	});

	it('streams late Twitch usage and updates a cached detail on the next request', async () => {
		vi.useFakeTimers();
		try {
			const entry = getServerProvider('twitch')!;
			const counts = Promise.withResolvers<Record<string, number>>();
			vi.spyOn(entry.usage!, 'globalBadges').mockReturnValue(counts.promise);
			vi.spyOn(entry.dates!, 'globalBadges').mockResolvedValue({});
			vi.spyOn(entry, 'globalBadges').mockResolvedValue([
				{
					id: 'late',
					version: '1',
					title: 'Late',
					provider: 'twitch',
					description: null,
					image: 'https://static-cdn.jtvnw.net/badges/v1/bca0f353-1293-4a9a-adac-8e17fdf9b5b3/3'
				}
			]);
			responses({ 'gql.twitch.tv': [{ body: { data: { user: null } } }] });
			const late = new LateUsage();
			const ref = resolveBadge('twitch', 'late/1');
			const first = fetchBadge(ref, i18n, late);
			await vi.advanceTimersByTimeAsync(USAGE_DEADLINE);
			expect((await first).uses).toBeUndefined();
			counts.resolve({ 'late/1': 0, 'other/2': 5 });
			await expect(late.collect()).resolves.toEqual({ twitch: { 'late/1': 0 } });
			expect((await fetchBadge(ref, i18n)).uses).toBe(0);
		} finally {
			vi.useRealTimers();
			vi.restoreAllMocks();
		}
	});

	it.each([
		['7TV Subscriber - 2 Years', 'Suscriptor de 7TV - 2 Años'],
		['7TV Subscriber - 1 Year, V2', 'Suscriptor de 7TV - 1 Año, V2'],
		['Subscriber - Founder, V2', 'Subscriber - Founder, V2'],
		['7TV Subscriber - 6 Months', 'Suscriptor de 7TV - 6 Meses'],
		['7TV Subscriber - 1 Year, 9 Months', 'Suscriptor de 7TV - 1 Año y 9 Meses'],
		['7TV Subscriber - 1 Month', 'Suscriptor de 7TV - 1 Mes'],
		['Dino', 'Dino'],
		['7TV Subscriber - Special', '7TV Subscriber - Special']
	])('localizes only subscriber durations in %s and preserves English titles', (name, es) => {
		expect(badgeTitle(name, i18n)).toBe(es);
		expect(badgeTitle(name, createTranslator('en'))).toBe(name);
	});

	it.each([
		[
			'es',
			{
				title: 'Suscriptor de 7TV - 1 Año y 9 Meses',
				label: 'Suscriptor de 7TV',
				value: '1 Año y 9 Meses'
			}
		],
		[
			'en',
			{
				title: '7TV Subscriber - 1 Year, 9 Months',
				label: '7TV Subscriber',
				value: '1 Year, 9 Months'
			}
		]
	] as const)('splits 7TV subscriber titles for tiles in %s', (locale, expected) => {
		expect(badgeText('7TV Subscriber - 1 Year, 9 Months', createTranslator(locale))).toEqual(
			expected
		);
	});

	it('moves the 7TV version into the tile label', () => {
		expect(badgeText('7TV Subscriber - 6 Months, V2', i18n)).toEqual({
			title: 'Suscriptor de 7TV - 6 Meses, V2',
			label: 'Suscriptor de 7TV, V2',
			value: '6 Meses'
		});
		expect(badgeText('7TV Subscriber - 6 Months, V2', createTranslator('en'))).toEqual({
			title: '7TV Subscriber - 6 Months, V2',
			label: '7TV Subscriber, V2',
			value: '6 Months'
		});
	});

	it('keeps other 7TV titles whole', () => {
		expect(badgeText('Dino', i18n)).toEqual({ title: 'Dino' });
	});

	it('formats years and months without Intl.DurationFormat', () => {
		vi.stubGlobal('Intl', Object.create(Intl, { DurationFormat: { value: undefined } }));
		expect(badgeTitle('7TV Subscriber - 2 Years, 1 Month', i18n)).toBe(
			'Suscriptor de 7TV - 2 Años y 1 Mes'
		);
	});

	it.each([
		['ffz', '46622312', 'FrankerFaceZ'],
		['bttv', '99257753', 'BetterTTV']
	])('resolves the %s owner once by Twitch ID', async (provider, id, username) => {
		const avatar = 'https://example.com/avatar.png';
		const user = {
			id,
			login: username.toLowerCase(),
			displayName: username,
			profileImageURL: avatar
		};
		const fetch = responses({ 'gql.twitch.tv': [{ body: { data: { user } } }] });
		const lookup = getServerProvider(provider)!.badge!;
		const globals = ['1', '2'].map((id) => ({
			id,
			provider,
			title: 'Badge',
			animated: false,
			image: svg,
			version: '',
			description: null
		}));
		for (const badge of globals) {
			await expect(lookup(badge.id, { i18n, globals })).resolves.toMatchObject({
				owner: {
					id,
					username,
					avatar,
					source: `https://twitch.tv/${username}`,
					platform: 'twitch'
				}
			});
		}
		expect(fetch).toHaveBeenCalledTimes(1);
		expect(fetch).toHaveBeenCalledWith(
			'https://gql.twitch.tv/gql',
			expect.objectContaining({
				body: expect.stringContaining(JSON.stringify({ user: id }))
			})
		);
	});

	it('keeps the badge available when the owner cannot be fetched', async () => {
		responses({ 'gql.twitch.tv': [{ status: 503 }] });
		const globals = [
			{ id: '1', provider: 'ffz', title: 'Badge', image: svg, version: '', description: null }
		];
		await expect(globalBadgeById('ffz', '999')('1', { i18n, globals })).resolves.toMatchObject({
			name: 'Badge',
			owner: null
		});
	});

	it('looks up 7TV by ULID, keeps all WebP scales and joins owner counts by ID', async () => {
		const fetch = responses({
			'gql.twitch.tv': [
				{
					body: {
						data: {
							user: {
								id: '503012119',
								login: '7tvapp',
								displayName: '7TVApp',
								profileImageURL: 'https://example.com/avatar.png'
							}
						}
					}
				}
			],
			'7tv.io': [stv([moving])],
			'api.lilb.dev': [{ body: { badges: [{ id, count: 14 }] } }]
		});
		const ref = resolveBadge('stv', id);
		const badge = await fetchBadge(ref, i18n);
		expect(badge).toMatchObject({
			id,
			provider: '7tv',
			name: 'Dino',
			owner: { id: '503012119', username: '7TVApp' },
			description: 'A dinosaur',
			tags: ['dino'],
			uses: 14,
			animated: true,
			version: '',
			global: true,
			images: [1, 2, 3, 4].map((scale) => `${base}${scale}x.webp`)
		});
		const proxy = new URL(cdnImage(badge.images[3]));
		expect(proxy.host).toBe('wsrv.nl');
		expect(proxy.searchParams.get('n')).toBe('-1');
		expect(proxy.searchParams.get('output')).toBe('webp');
		await expect(fetchBadge({ ...ref, id: 'missing' }, i18n)).rejects.toMatchObject({
			status: 404
		});
		expect(fetch).toHaveBeenCalledTimes(3);
		expect(fetch).toHaveBeenCalledWith(
			'https://gql.twitch.tv/gql',
			expect.objectContaining({
				body: expect.stringContaining(JSON.stringify({ user: '503012119' }))
			})
		);
	});

	it('filters across providers, including Twitch and Kick in static results', async () => {
		responses({
			'7tv.io': [stv([moving, { ...moving, id: 'still', images: [file(1, 1)] }])],
			'gql.twitch.tv': [
				{
					body: {
						data: {
							badges: [
								{
									setID: 'vip',
									version: '1',
									title: 'VIP',
									image_url_4x: 'https://example.com/vip'
								}
							]
						}
					}
				}
			]
		});
		const badges = [
			...(await get7TVGlobalBadges(i18n)),
			...getKickGlobalBadges(i18n),
			...(await getTwitchGlobalBadges(i18n))
		];
		expect(availableDimensions(badges)).toEqual(['motion']);
		expect(applyFilters(badges, ['animated']).map((b) => b.id)).toEqual([id]);
		expect(applyFilters(badges, ['static'])).toEqual(badges.slice(1));
		expect(itemPath('badge', badges[0])).toBe(`/badge/7tv/${id}`);
	});

	it('counts listed FFZ users once and keeps the color and available sizes', async () => {
		const urls = {
			4: 'https://cdn.frankerfacez.com/badge/1/4',
			1: 'https://cdn.frankerfacez.com/badge/1/1'
		};
		responses({
			'api.frankerfacez.com': [
				{
					body: {
						badges: [{ id: 1, title: 'FFZ Developer', color: '#FAAF19', urls }],
						users: { 1: [11, 12, 12] }
					}
				}
			]
		});
		const globals = await getFFZGlobalBadges();
		expect(globals[0]).toMatchObject({ id: '1', image: urls[4], uses: 2, animated: false });
		expect(globals[0]).not.toHaveProperty('users');
		globals.unshift({ ...globals[0], provider: 'bttv', title: 'Other' });
		await expect(globalBadgeById('ffz')('1', { globals, i18n })).resolves.toMatchObject({
			name: 'FFZ Developer',
			color: '#FAAF19',
			images: [urls[1], urls[4]],
			uses: 2
		});
	});

	it('groups BetterTTV members by type and resolves Pro by UUID, independent of tier', async () => {
		const uuid = '446bb303-b9dd-4479-928c-5c02b02272c3';
		const url = `https://cdn.betterttv.net/badges/pro/${uuid}.webp`;
		const bytes = Buffer.alloc(21);
		bytes.write('RIFF');
		bytes.write('WEBPVP8X', 8);
		bytes[20] = 2;
		responses({
			'api.betterttv.net': [{ body: [member, member, { ...member, providerId: '2' }] }],
			'streamnook.app': [{ body: { badges: [{ id: uuid, url, tier: 25 }] } }],
			'cdn.betterttv.net': [new Response(bytes, { status: 206 })]
		});
		const globals = await withImageMotion(await getBTTVGlobalBadges(i18n));
		expect(globals).toMatchObject([
			{ id: '1', title: 'NightDev Developer', image: svg, uses: 2, animated: false },
			{ id: uuid, title: 'BetterTTV Pro (Nivel 25)', image: url, animated: true }
		]);
		const lookup = globalBadgeById('bttv');
		expect(imageRules('bttv').fixedSize).toEqual(['badge']);
		expect(getImageSizes('badge', 'bttv')).toEqual(
			[18, 36, 72].map((size) => ({ width: size, height: size }))
		);
		for (const item of globals) {
			const badge = await lookup(item.id, { globals, i18n });
			expect(badge.images).toEqual([item.image, item.image, item.image]);
			expect(badge.animated).toBe(item.animated);
			const origin = 'https://example.com';
			expect(largestImage(origin, 'badge', badge)).toMatchObject({ width: 72, height: 72 });
			expect(
				badgeSchema(badge, { origin, url: origin, description: '', credit: 'BetterTTV' })
			).toMatchObject({
				thumbnail: [18, 36].map((size) => ({
					width: { value: size },
					height: { value: size }
				}))
			});
		}
		await expect(lookup('25', { globals, i18n })).rejects.toMatchObject({ status: 404 });
	});

	it('keeps BetterTTV member badges when the optional Pro list is offline', async () => {
		vi.resetModules();
		const { getBTTVGlobalBadges } = await import('#lib/providers/bttv/badges.server.ts');
		responses({
			'api.betterttv.net': [{ body: [member] }],
			'streamnook.app': [{ status: 503 }]
		});
		await expect(getBTTVGlobalBadges(i18n)).resolves.toMatchObject([{ id: '1', uses: 1 }]);
	});

	it('rejects malformed catalogs and distinguishes unavailable providers from missing IDs', async () => {
		vi.resetModules();
		const { getBTTVGlobalBadges } = await import('#lib/providers/bttv/badges.server.ts');
		const { getFFZGlobalBadges } = await import('#lib/providers/ffz/badges.server.ts');
		responses({
			'7tv.io': [stv([{ ...moving, images: [file(4, 1, '.avif')] }])],
			'api.frankerfacez.com': [{ body: { badges: [{}] } }],
			'api.betterttv.net': [{ body: {} }],
			'streamnook.app': [{ body: { badges: [] } }]
		});
		await expect(get7TVGlobalBadges(i18n)).rejects.toMatchObject({ status: 502 });
		await expect(getFFZGlobalBadges()).rejects.toMatchObject({ status: 502 });
		await expect(getBTTVGlobalBadges(i18n)).rejects.toMatchObject({ status: 502 });
		await expect(globalBadgeById('ffz')('1', { globals: [], i18n })).rejects.toMatchObject({
			status: 503
		});
	});
});

describe('BetterTTV username effects', () => {
	const styles = `
.glow {
  text-shadow: 0 0 20px color-mix(in srgb, currentColor 80%, transparent);
}
/* a comment { with braces } */
@keyframes flareSweep {
  0% { background-position: 200% center, center; }
  50%, 100% { background-position: -200% center, center; }
}
.flare {
  --flare-duration: 8s;
  --flare-angle: 75deg;
  --bttv-username-effect-animation: flareSweep var(--flare-duration) linear infinite;
  background-image:
    linear-gradient(var(--flare-angle), transparent 40%, white 50%, transparent 60%),
    linear-gradient(currentColor, currentColor);
  background-size: 200% 100%, 100% 100%;
  background-repeat: no-repeat;
  background-position: 200% center, center;
  animation: var(--bttv-username-effect-animation);
}
@keyframes effectSweep {
  0% { background-position: 0px 0px; }
  100% { background-position: -96px -96px; }
}
.peach, .onyx {
  --effect-duration: 16s;
  --background-size: 96px 96px;
  background-size: var(--background-size);
  background-position: center;
  background-repeat: repeat;
  animation: effectSweep var(--effect-duration) linear infinite;
}
.peach { background-image: url(assets/username_effects/peach.png); filter: url(#stroke-peach); }
.onyx { background-image: url(assets/username_effects/onyx.png); }
.reducedMotion .peach { animation: none; }
.wave { display: inline-block; }`;
	const filters = `const COLORS = {
  'stroke-peach': '#5c2a14', // from peach.png
};`;
	const constants = `export const UsernameEffects = {
  GLOW: 'glow',
  FLARE: 'flare',
  PEACH: 'peach',
  ONYX: 'onyx',
  MISSING: 'missing',
};
export const UsernameHoverEffects = { WAVE: 'wave' };`;
	const repository = 'https://raw.githubusercontent.com/night/BetterTTV/master/src';

	it('reads the effects, their motion and outline from the extension source', async () => {
		const { getBTTVPaints } = await import('#lib/providers/bttv/paints.server.ts');
		const fetch = vi.fn(async (input: string | URL) => {
			const url = String(input);
			if (url.endsWith('.css')) return new Response(styles);
			if (url.endsWith('.jsx')) return new Response(filters);
			if (url.endsWith('constants.js')) return new Response(constants);
			const still = Buffer.from('89504e470d0a1a0a0000000049444154', 'hex');
			return new Response(still);
		});
		vi.stubGlobal('fetch', fetch);

		const paints = await withPaintMotion(await getBTTVPaints());
		expect(paints.map(({ id }) => id)).toEqual(['glow', 'flare', 'peach', 'onyx']);
		expect(paints[0]).toMatchObject({
			title: 'Glow',
			animated: false,
			style: {
				image: '',
				filter: 'drop-shadow(0 0 20px color-mix(in srgb, var(--user-color) 80%, transparent))'
			}
		});
		expect(paints[1]).toMatchObject({
			animated: true,
			style: {
				image: expect.stringMatching(
					/^linear-gradient\(75deg, .*\), linear-gradient\(var\(--user-color\), var\(--user-color\)\)$/
				),
				layout: { size: '200% 100%, 100% 100%', repeat: 'no-repeat' },
				motion: {
					duration: 8000,
					easing: 'linear',
					frames: [
						{ offset: 0, position: '200% center, center' },
						{ offset: 0.5, position: '-200% center, center' },
						{ offset: 1, position: '-200% center, center' }
					]
				}
			}
		});
		expect(paints[2]).toMatchObject({
			title: 'Peach',
			animated: true,
			style: {
				image: `url("${repository}/assets/username_effects/peach.png")`,
				filter: null,
				outline: '#5c2a14',
				layout: { position: 'center', size: '96px 96px', repeat: 'repeat' },
				motion: {
					duration: 16000,
					frames: [{ position: '0px 0px' }, { position: '-96px -96px' }]
				}
			}
		});
		expect(paints[3].style).not.toHaveProperty('outline');
	});

	it('fails when the source has no effects', async () => {
		const { getBTTVPaints } = await import('#lib/providers/bttv/paints.server.ts');
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => new Response('.wave { display: inline-block; }'))
		);
		await expect(getBTTVPaints()).rejects.toMatchObject({ status: 502 });
	});
});

describe('platform image motion', () => {
	const i18n = createTranslator('en');
	it('uses 7TV flags without requesting any global emote images', async () => {
		const fetch = responses({
			'7tv.io': [
				{
					body: {
						data: {
							emoteSets: {
								global: {
									emotes: {
										items: [
											{
												id: '01MA03RFPXFEMTED153P0XSD5N',
												alias: 'test',
												emote: { flags: { animated: true } }
											},
											{
												id: '01M9V4JCPXEKGRF54T8CCXNFEA',
												alias: 'unknown',
												emote: null
											}
										]
									}
								}
							}
						}
					}
				}
			]
		});
		const items = await fetchGlobalEmotes('7tv');
		expect(items.map((item) => item.animated)).toEqual([true, undefined]);
		expect(fetch).toHaveBeenCalledTimes(1);
		expect(String(vi.mocked(globalThis.fetch).mock.calls[0][1]?.body)).toContain('animated');
	});
	it('detects Kick globals and preserves unknown results', async () => {
		const fetch = responses({
			'kick.com': [
				{
					body: [
						{
							emotes: [
								{ id: 801, name: 'a' },
								{ id: 802, name: 'b' },
								{ id: 803, name: 'c' }
							]
						}
					]
				}
			],
			'files.kick.com': [
				new Response('GIF89a'),
				new Response(new Uint8Array([255, 216])),
				new Response('unknown')
			]
		});
		const catalog = await getKickGlobalEmotes();
		expect(fetch).toHaveBeenCalledTimes(1);
		const globals = await withImageMotion(catalog);
		expect(globals.map((item) => item.animated)).toEqual([true, false, undefined]);
		expect((await getKickEmote('801', { ...context, global: globals[0] })).animated).toBe(true);
		expect(fetch).toHaveBeenCalledTimes(4);
	});
	it('reads original Kick subscriber badges and shares the result with details', async () => {
		const data = {
			id: 1,
			user_id: 1,
			user: { username: 'test' },
			slug: 'test',
			chatroom: {},
			subscriber_badges: [{ id: 901, months: 1 }],
			offline_banner_image: {
				src: 'https://files.kick.com/images/channel/1/offline_banner/conversion/f12b35ae-d7c5-49e6-bddf-e319b4b8c0cf-fullsize.webp'
			},
			recent_categories: [{ name: 'Old', slug: 'old' }]
		};
		const past = (start: string, title: string) => ({
			start_time: start,
			duration: 3_600_000,
			session_title: title,
			categories: [{ name: 'Just Chatting', slug: 'just-chatting', banner: { url: 'box' } }]
		});
		const fetch = responses({
			'kick.com': [
				{
					body: [
						{ user_id: 1, emotes: [{ id: 804, name: 'test', subscribers_only: true }] }
					]
				},
				{ body: data },
				{
					body: [
						past('2026-12-17 22:08:46', 'Older'),
						past('2026-12-19 19:34:30', 'Latest')
					]
				}
			],
			'files.kick.com': [new Response('GIF89a'), new Response('GIF89a'), new Response()]
		});
		const channel = await getKickChannel('test', i18n);
		expect(channel.content.sub?.emotes[0].animated).toBe(true);
		expect(channel.content.sub?.badges[0].animated).toBe(true);
		expect(channel.user.offline).toEqual({
			title: 'Latest',
			image: 'https://files.kick.com/images/channel/1/offline_banner/f12b35ae-d7c5-49e6-bddf-e319b4b8c0cf',
			category: {
				name: 'Just Chatting',
				url: 'https://kick.com/category/just-chatting',
				boxArt: 'box'
			},
			streamedAt: new Date('2026-12-19T20:34:30Z')
		});
		expect((await getKickBadge('901', { globals: [], i18n })).animated).toBe(true);
		expect(fetch).toHaveBeenCalledTimes(6);
	});
	it('only probes the requested subscriber badge', async () => {
		const fetch = responses({
			'kick.com': [
				{
					body: {
						id: 2,
						slug: 'tester',
						user: { username: 'tester' },
						subscriber_badges: [
							{ id: 902, months: 1 },
							{ id: 903, months: 2 }
						]
					}
				}
			],
			'files.kick.com': [new Response('GIF89a')]
		});
		const badge = await getKickBadge('subscriber/1/tester', { globals: [], i18n });
		expect(badge.animated).toBe(true);
		expect(badge.related.list[0].animated).toBeUndefined();
		expect(fetch).toHaveBeenCalledTimes(2);
	});
	it('maps YouTube membership images as still without probing their bytes', async () => {
		const fetch = responses({ 'yt3.ggpht.com': [new Response(), new Response()] });
		expect(toEmoteList([{ id: 'emoji', name: 'test' }])[0].animated).toBe(false);
		expect(toBadgeList([{ id: 'badge', months: 1 }], i18n)[0].animated).toBe(false);
		expect((await getYouTubeEmote('emoji', context)).animated).toBe(false);
		expect((await getYouTubeBadge('badge', { globals: [], i18n })).animated).toBe(false);
		expect(fetch).toHaveBeenCalledTimes(2);
	});
});

describe('YouTube streams', () => {
	const lockup = (
		id: string,
		badge: string,
		style = 'THUMBNAIL_OVERLAY_BADGE_STYLE_DEFAULT'
	) => ({
		richItemRenderer: {
			content: {
				lockupViewModel: {
					contentId: id,
					metadata: { lockupMetadataViewModel: { title: { content: `Title ${id}` } } },
					contentImage: {
						thumbnailViewModel: {
							image: {
								sources: [
									{ url: `https://i.ytimg.com/vi/${id}/hq.jpg`, width: 480 }
								]
							},
							overlays: [
								{
									thumbnailBottomOverlayViewModel: {
										badges: [
											{
												thumbnailBadgeViewModel: {
													text: badge,
													badgeStyle: style
												}
											}
										]
									}
								}
							]
						}
					}
				}
			}
		}
	});
	const grid = (...items: unknown[]) => ({
		contents: {
			twoColumnBrowseResultsRenderer: {
				tabs: [
					{
						tabRenderer: {
							selected: true,
							content: { richGridRenderer: { contents: items } }
						}
					}
				]
			}
		}
	});

	it('tells upcoming streams from aired ones without reading their labels', async () => {
		const fetch = responses({
			'www.youtube.com': [
				{
					body: grid(
						lockup('upcoming001', 'Próximamente'),
						lockup('premiere001', 'Estreno'),
						lockup('aired000001', '5:33:57'),
						lockup('aired000002', '12:04')
					)
				}
			]
		});
		const lookup = await findStream('UCabc', 'es');
		expect(lookup.stream).toBeNull();
		expect(lookup.past).toEqual(['aired000001', 'aired000002']);
		expect(lookup.latest).toMatchObject({ id: 'aired000001', title: 'Title aired000001' });
		const [, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
		expect(JSON.parse(String(init.body)).context.client.hl).toBe('es');
	});

	it('reads the game card and the date of a video in any language', async () => {
		responses({
			'www.youtube.com': [
				{
					body: {
						engagementPanels: [
							{
								cardViewModel: {
									accessibilityId: 'gaming_hero_card',
									background: {
										heroCardBackgroundViewModel: {
											image: {
												sources: [
													{ url: 'https://yt3.ggpht.com/box', width: 350 }
												]
											}
										}
									},
									bodyContent: {
										heroCardBodyViewModel: {
											bodyContent: {
												linearLayoutViewModel: {
													items: [
														{
															contentMetadataViewModel: {
																metadataRows: [
																	{
																		metadataParts: [
																			{
																				text: {
																					content:
																						'Grand Theft Auto V'
																				}
																			}
																		]
																	}
																]
															}
														}
													]
												}
											},
											topContent: {
												thumbnailBadgeViewModel: { text: 'Juego' }
											}
										}
									},
									rendererContext: {
										commandContext: {
											onTap: {
												innertubeCommand: {
													commandMetadata: {
														webCommandMetadata: {
															url: '/channel/UCOquqcRMJmURiGfEnaitptg'
														}
													}
												}
											}
										}
									}
								}
							}
						]
					}
				},
				{
					body: {
						microformat: {
							playerMicroformatRenderer: {
								publishDate: '2024-11-30T11:30:44-08:00',
								liveBroadcastDetails: {
									startTimestamp: '2024-11-30T17:31:46+00:00',
									endTimestamp: '2024-11-30T19:21:54+00:00'
								}
							}
						}
					}
				}
			]
		});
		expect(await videoDetails('aired000001', 'es')).toEqual({
			category: {
				name: 'Grand Theft Auto V',
				url: 'https://www.youtube.com/channel/UCOquqcRMJmURiGfEnaitptg',
				boxArt: 'https://yt3.ggpht.com/box'
			},
			streamedAt: new Date('2024-11-30T19:21:54Z')
		});
	});
});
