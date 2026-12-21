import type { ProviderMeta } from './types';

import { emoteIdCandidates, getEmoteByLink } from '#lib/emotes/getEmoteByLink.ts';
import { getChannelByLink } from '#lib/channels/getChannelByLink.ts';
import { resolveProvider, canonicalId, providers } from './index';
import { loadProviders, indexAliases } from './registry';
import { describe, expect, it } from 'vitest';

const meta = (id: string, extra: Partial<ProviderMeta> = {}): ProviderMeta => ({
	id,
	name: id.toUpperCase(),
	website: `https://${id}.example`,
	order: 0,
	kind: 'extension',
	...extra
});

const modules = (...list: ProviderMeta[]) =>
	Object.fromEntries(list.map((item) => [`./${item.id}/index.ts`, { default: item }]));

describe('discovery', () => {
	it('finds every provider folder, sorted by order', () => {
		expect(providers.map(({ id }) => id)).toEqual([
			'twitch',
			'youtube',
			'kick',
			'bttv',
			'ffz',
			'7tv',
			'jiltv'
		]);
	});

	it('declares image motion detection only for kinds missing provider flags', () => {
		expect(
			Object.fromEntries(
				providers
					.filter((meta) => meta.detectMotion)
					.map((meta) => [meta.id, meta.detectMotion])
			)
		).toEqual({
			kick: ['emote', 'badge'],
			bttv: ['badge', 'paint'],
			jiltv: ['badge', 'paint']
		});
	});

	it('sorts by order, then by ID', () => {
		const list = loadProviders(
			modules(meta('b', { order: 1 }), meta('c', { order: 0 }), meta('a', { order: 1 }))
		);
		expect(list.map(({ id }) => id)).toEqual(['c', 'a', 'b']);
	});

	it('rejects modules without metadata', () => {
		expect(() => loadProviders({ './a/index.ts': {} })).toThrow('has no default export');
	});

	it('rejects an ID that does not match its folder', () => {
		expect(() => loadProviders({ './a/index.ts': { default: meta('b') } })).toThrow(
			'must match its folder name'
		);
	});

	it('rejects the same ID twice', () => {
		expect(() =>
			loadProviders({
				'./a/index.ts': { default: meta('a') },
				'/other/a/index.ts': { default: meta('a') }
			})
		).toThrow('"a" is defined twice');
	});

	it.each([
		['name', { name: '' }],
		['order', { order: Number.NaN }],
		['kind', { kind: 'bot' as ProviderMeta['kind'] }],
		['emoteSearch.order', { emoteSearch: { order: Number.NaN } as ProviderMeta['emoteSearch'] }]
	])('rejects a missing or invalid %s', (_field, extra) => {
		expect(() => loadProviders(modules(meta('a', extra)))).toThrow('[Providers]');
	});

	it('rejects an alias that another provider uses', () => {
		expect(() =>
			indexAliases([meta('a', { aliases: ['x'] }), meta('b', { aliases: ['X'] })])
		).toThrow('alias "x" of b is taken by a');
		expect(() => indexAliases([meta('a'), meta('b', { aliases: ['a'] })])).toThrow(
			'taken by a'
		);
	});

	it('resolves every ID and alias in any case', () => {
		for (const { id, aliases = [] } of providers) {
			for (const name of [id, ...aliases]) {
				expect(resolveProvider(name.toUpperCase())).toBe(id);
			}
		}
	});
});

describe('provider links', () => {
	const ulid = '01F6MZGCNG000255K4X1K0NEDK';

	it.each([
		['https://static-cdn.jtvnw.net/emoticons/v2/25/default/dark/3.0', 'twitch', '25'],
		['https://kick.com/emotes/37226', 'kick', '37226'],
		[
			'https://cdn.betterttv.net/emote/566ca04265dbbdab32ec054a/3x.webp',
			'bttv',
			'566ca04265dbbdab32ec054a'
		],
		['https://www.frankerfacez.com/emoticon/128054-OMEGALUL', 'ffz', '128054'],
		[`https://cdn.7tv.app/emote/${ulid}/4x.webp`, '7tv', ulid],
		[`https://cdn.jiltv.app/emotes/${ulid}/2/4x.webp`, 'jiltv', ulid]
	])('reads the emote in %s', (link, provider, id) => {
		expect(getEmoteByLink(link)).toEqual({ provider, id });
	});

	it.each([
		['https://twitch.tv/xqc', '/channel/twitch/xqc'],
		[
			'https://www.youtube.com/channel/UCX6OQ3DkcsbYNE6H8uQQuVA',
			'/channel/youtube/UCX6OQ3DkcsbYNE6H8uQQuVA'
		],
		['https://youtube.com/@YouTube/videos', '/channel/youtube/YouTube'],
		['https://kick.com/xqc', '/channel/kick/xqc']
	])('reads the channel in %s', (link, path) => {
		expect(getChannelByLink(link)).toBe(path);
	});

	it('only offers providers whose ID format fits', () => {
		expect(emoteIdCandidates('emotesv2_0123456789abcdef0123456789abcdef')).toEqual([
			{ provider: 'twitch', id: 'emotesv2_0123456789abcdef0123456789abcdef' }
		]);
		expect(emoteIdCandidates('KEKW')).toEqual([]);
	});

	it('leaves IDs alone for providers with one format', () => {
		for (const { id } of providers.filter((item) => !item.canonicalId)) {
			expect(canonicalId(id, 'Some-ID')).toBe('Some-ID');
		}
	});
});
