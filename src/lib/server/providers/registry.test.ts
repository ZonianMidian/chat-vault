import type { Badges, Badge, Emote } from '#lib/types/common.ts';
import type { ProviderMeta } from '#lib/providers/types.ts';
import type { ServerProvider } from './types';
import type { Translator } from '../i18n';

import { providers as metas } from '#lib/providers/index.ts';
import { loadServerProviders, providers } from './index';
import { describe, expect, it, vi } from 'vitest';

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

describe('server registry', () => {
	it('pairs each provider with its server module', () => {
		expect(providers.length).toBeGreaterThan(0);
		expect(providers.map(({ id, meta }) => [id, meta])).toEqual(
			metas.map((meta) => [meta.id, meta])
		);
	});

	it('requires a server module with the base capabilities', () => {
		expect(() => load([meta('a')], {})).toThrow('a/index.server.ts has no default export');
		expect(() =>
			load([meta('a')], { a: { emote: noop } as unknown as ServerProvider })
		).toThrow('"emote" and "globalEmotes" are required');
	});
});

describe('automatic cache', () => {
	const context = { global: null, origins: [] };
	const i18n = { locale: 'en' } as Translator;
	const badge = (id: string) => ({ id }) as Badge;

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

	it('lets a provider turn the cache off for one capability', async () => {
		const globalBadges = vi.fn(async () => [] as Badges[]);
		const [entry] = load([meta('auto-c')], {
			'auto-c': server({ globalBadges, cache: { globalBadges: false } })
		});

		await entry.globalBadges!(i18n);
		await entry.globalBadges!(i18n);

		expect(globalBadges).toHaveBeenCalledTimes(2);
	});
});
