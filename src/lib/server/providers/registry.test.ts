import type { Badges, Badge, Emote, Set } from '#lib/types/common.ts';
import type { ProviderMeta } from '#lib/providers/types.ts';
import type { ServerProvider } from './types';
import type { Translator } from '../i18n';

import { loadServerProviders, capabilities, providers } from './index';
import { describe, expect, it, vi } from 'vitest';
import { globalJobs } from './refresh';

vi.mock('#lib/server/logger.ts', () => ({
	log: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}));
vi.mock('#lib/server/redis.ts', () => ({ getRedis: () => null }));

const noop = async () => {
	throw new Error('not called');
};

const meta = (id: string, extra: Partial<ProviderMeta> = {}): ProviderMeta => ({
	id,
	name: id,
	website: `https://${id}.example`,
	order: 0,
	kind: 'platform',
	...extra
});

const server = (extra: Partial<ServerProvider> = {}): ServerProvider => ({
	emote: noop,
	globalEmotes: noop,
	...extra
});

const load = (metas: ProviderMeta[], servers: Record<string, ServerProvider | undefined>) =>
	loadServerProviders(
		metas,
		Object.fromEntries(
			Object.entries(servers).map(([id, value]) => [
				`/src/lib/providers/${id}/index.server.ts`,
				{ default: value }
			])
		)
	);

const channel = {
	hosts: ['a.example'],
	paths: ['*/:username'],
	reserved: [],
	isLogin: () => true,
	url: String
};

describe('server registry', () => {
	it('pairs each provider with its server module', () => {
		expect(providers.map(({ id, meta }) => [id, meta.id])).toEqual(
			['twitch', 'youtube', 'kick', 'bttv', 'ffz', '7tv', 'jiltv'].map((id) => [id, id])
		);
	});

	it('requires a server module with the base capabilities', () => {
		expect(() => load([meta('a')], {})).toThrow('a/index.server.ts has no default export');
		expect(() =>
			load([meta('a')], { a: { emote: noop } as unknown as ServerProvider })
		).toThrow('"emote" and "globalEmotes" are required');
	});

	it('rejects a server module without metadata', () => {
		expect(() => load([meta('a')], { a: server(), b: server() })).toThrow(
			'b/index.server.ts has no b/index.ts'
		);
	});

	it.each([
		[
			'search metadata without a search',
			meta('a', {
				emoteSearch: {
					order: 0,
					zeroWidth: false,
					personal: false,
					owner: false,
					date: false,
					minQuery: 1
				}
			}),
			server()
		],
		['a search without metadata', meta('a'), server({ searchEmotes: noop })],
		['channel links without channels', meta('a', { channel }), server()],
		['channels without channel links', meta('a'), server({ channel: noop })],
		[
			'a channel search without a search order',
			meta('a', { channel }),
			server({ channel: noop, searchChannels: noop })
		]
	])('rejects %s', (_name, provider, module) => {
		expect(() => load([provider], { a: module })).toThrow('go together');
	});

	it('only takes channel emotes for providers with channels', () => {
		expect(() => load([meta('a')], { a: server({ channelEmotes: { b: noop } }) })).toThrow(
			'"channelEmotes.b" needs a provider with channels'
		);
	});

	it('lists what each provider supports', () => {
		expect(
			Object.fromEntries(providers.map((entry) => [entry.id, capabilities(entry)]))
		).toEqual({
			twitch: {
				badge: true,
				badgeUsers: false,
				globalBadges: true,
				paint: false,
				paintUsers: false,
				globalPaints: false,
				channel: true,
				emoteChannels: false,
				set: true,
				searchEmotes: true,
				searchChannels: true
			},
			youtube: {
				badge: true,
				badgeUsers: false,
				globalBadges: false,
				paint: false,
				paintUsers: false,
				globalPaints: false,
				channel: true,
				emoteChannels: false,
				set: false,
				searchEmotes: false,
				searchChannels: true
			},
			kick: {
				badge: true,
				badgeUsers: false,
				globalBadges: true,
				paint: false,
				paintUsers: false,
				globalPaints: false,
				channel: true,
				emoteChannels: false,
				set: false,
				searchEmotes: false,
				searchChannels: true
			},
			bttv: {
				badge: true,
				badgeUsers: true,
				globalBadges: true,
				paint: true,
				paintUsers: false,
				globalPaints: true,
				channel: false,
				emoteChannels: true,
				set: true,
				searchEmotes: true,
				searchChannels: false
			},
			ffz: {
				badge: true,
				badgeUsers: true,
				globalBadges: true,
				paint: false,
				paintUsers: false,
				globalPaints: false,
				channel: false,
				emoteChannels: true,
				set: true,
				searchEmotes: true,
				searchChannels: false
			},
			jiltv: {
				badge: true,
				badgeUsers: false,
				globalBadges: true,
				paint: true,
				paintUsers: false,
				globalPaints: true,
				channel: false,
				emoteChannels: true,
				set: true,
				searchEmotes: true,
				searchChannels: false
			},
			'7tv': {
				badge: true,
				badgeUsers: true,
				globalBadges: true,
				paint: true,
				paintUsers: true,
				globalPaints: true,
				channel: false,
				emoteChannels: true,
				set: true,
				searchEmotes: true,
				searchChannels: false
			}
		});
	});
});

describe('automatic cache', () => {
	const context = { global: null, origins: [] };
	const i18n = { locale: 'en' } as Translator;
	const badge = (id: string) => ({ id }) as Badge;

	it('keeps the extension badge catalogs warm', () => {
		const jobs = globalJobs(providers, 3_600_000).map(({ name }) => name);
		for (const provider of ['7tv', 'ffz', 'bttv', 'jiltv']) {
			expect(jobs).toContain(`${provider}:globalEmotes`);
			expect(jobs).toContain(`${provider}:globalBadges:en`);
		}
		expect(jobs).toEqual(expect.arrayContaining(['7tv:globalPaints', 'jiltv:globalPaints']));
		// Built in, with nothing to fetch
		expect(jobs).not.toContain('bttv:globalPaints');
	});

	it('caches a capability that has no cache code of its own', async () => {
		const emote = vi.fn(async (id: string) => ({ id }) as Emote);
		const [entry] = load([meta('auto-a')], { 'auto-a': server({ emote }) });

		await entry.emote('1', context);
		await entry.emote('1', context);
		await entry.emote('2', context);

		expect(emote.mock.calls.map(([id]) => id)).toEqual(['1', '2']);
	});

	it('keys by the arguments that change the answer, such as the locale', async () => {
		const badgeFn = vi.fn(async (id: string) => badge(id));
		const [entry] = load([meta('auto-b')], { 'auto-b': server({ badge: badgeFn }) });

		await entry.badge!('x', { i18n, globals: [] });
		await entry.badge!('x', { i18n, globals: [badge('other') as unknown as Badges] });
		await entry.badge!('x', { i18n: { locale: 'es' } as Translator, globals: [] });

		expect(badgeFn).toHaveBeenCalledTimes(2);
	});

	it('lets a provider shorten the fresh TTL of one capability', async () => {
		vi.useFakeTimers({ now: 0, toFake: ['Date'] });
		const set = vi.fn(async (id: string) => ({ id }) as Set);
		const [entry] = load([meta('auto-e')], { 'auto-e': server({ set, cache: { set: 1 } }) });

		await entry.set!('s');
		vi.setSystemTime(20_000);
		await entry.set!('s');
		vi.useRealTimers();

		expect(set).toHaveBeenCalledTimes(2);
	});

	it('lets a provider turn the cache off for one capability', async () => {
		const globalBadges = vi.fn(async () => [] as Badges[]);
		const [entry] = load([meta('auto-c')], {
			'auto-c': server({ globalBadges, cache: { globalBadges: false } })
		});

		await entry.globalBadges!(i18n);
		await entry.globalBadges!(i18n);

		expect(globalBadges).toHaveBeenCalledTimes(2);
	});

	it('leaves capabilities a provider does not have undefined', () => {
		const [entry] = load([meta('auto-d')], { 'auto-d': server() });

		expect(entry.set).toBeUndefined();
		expect(entry.extras).toBeUndefined();
		expect(capabilities(entry)).toMatchObject({ set: false, badge: false });
	});
});
