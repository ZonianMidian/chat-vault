import type { Badges, Emotes, Paints } from '#lib/types/common.ts';

import { sitemapEntries, renderSitemap } from './sitemap';
import { describe, expect, it, vi } from 'vitest';

vi.mock('./emotes/fetchGlobals', () => ({
	fetchGlobalEmotes: async () => [],
	fetchAllGlobalEmotes: async (): Promise<Emotes[]> => [
		{
			id: '1',
			name: 'Old',
			provider: 'twitch',
			owner: null,
			image: '//cdn.example/1.png?a=1&b=2',
			createdAt: '2024-05-01T10:00:00Z'
		},
		{
			id: '2',
			name: 'New',
			provider: 'twitch',
			owner: null,
			image: '/2.png',
			createdAt: '2025-06-02T10:00:00Z'
		}
	]
}));
vi.mock('./emotes/fetchSpecials', () => ({
	fetchAllSpecialEmotes: async (): Promise<Emotes[]> => [
		{
			id: '3',
			name: 'Special',
			provider: 'twitch',
			owner: null,
			image: '/3.png',
			createdAt: '2023-04-03T10:00:00Z'
		}
	]
}));
vi.mock('./badges/fetchGlobals', () => ({
	fetchAllGlobalBadges: async (): Promise<Badges[]> => {
		throw new Error('unavailable');
	}
}));
vi.mock('./paints/fetchPaints', () => ({
	fetchAllGlobalPaints: async (): Promise<Paints[]> => [
		{ id: 'p', title: 'Paint', provider: '7tv', style: {} as Paints['style'] }
	]
}));
vi.mock('./logger', () => ({ log: { warn: vi.fn() } }));

describe('sitemap', () => {
	it('lists each page with the date it was added, and lists with their newest item', async () => {
		const entries = await sitemapEntries();
		const byPath = new Map(entries.map((entry) => [entry.path, entry.lastmod]));

		expect(byPath.get('/emote/twitch/1')).toBe('2024-05-01');
		expect(byPath.get('/emote/global')).toBe('2025-06-02');
		expect(byPath.get('/emote/special')).toBe('2023-04-03');
		expect(byPath.get('/emote/twitch/3')).toBe('2023-04-03');
		expect(byPath.has('/paint/7tv/p')).toBe(true);
		expect(byPath.get('/badge/global')).toBeUndefined();
		expect(byPath.size).toBe(entries.length);
	});

	it('writes absolute, escaped URLs', async () => {
		const xml = renderSitemap('https://vault.example', await sitemapEntries());

		expect(xml).toContain('<loc>https://vault.example/emote/twitch/1</loc>');
		expect(xml).toContain('<image:loc>https://cdn.example/1.png?a=1&amp;b=2</image:loc>');
		expect(xml).toContain('<image:loc>https://vault.example/2.png</image:loc>');
		expect(xml).not.toContain('<lastmod>undefined');
		expect(xml).not.toContain('<loc>http://');
	});
});
