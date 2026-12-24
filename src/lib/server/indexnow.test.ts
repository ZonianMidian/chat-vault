import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
	key: 'abcdef123456',
	origin: 'https://vault.example' as string | null,
	paths: ['/', '/emote/twitch/1'],
	store: null as Set<string> | null
}));

vi.mock('./config', () => ({
	config: {
		indexNow: {
			get key() {
				return state.key;
			}
		}
	}
}));
vi.mock('./origin', () => ({ configuredOrigin: () => state.origin }));
vi.mock('./sitemap', () => ({
	sitemapEntries: async () => state.paths.map((path) => ({ path }))
}));
vi.mock('./redis', () => ({
	getRedis: () =>
		state.store && {
			smembers: async () => [...state.store!],
			sadd: async (_: string, ...paths: string[]) => paths.forEach((p) => state.store!.add(p))
		}
}));
vi.mock('./logger', () => ({ log: { info: vi.fn(), warn: vi.fn() } }));

const requestOk = vi.hoisted(() => vi.fn());
vi.mock('./http', () => ({ requestOk }));

async function load() {
	vi.resetModules();
	return import('./indexnow');
}

const sent = (call = 0) => JSON.parse(requestOk.mock.calls[call][2].body);

beforeEach(() => {
	requestOk.mockReset().mockResolvedValue(new Response());
	Object.assign(state, {
		key: 'abcdef123456',
		origin: 'https://vault.example',
		paths: ['/', '/emote/twitch/1'],
		store: new Set<string>()
	});
});

describe('submitNewPages', () => {
	it('submits every page once, then only new ones', async () => {
		const { submitNewPages } = await load();

		expect(await submitNewPages()).toBe('refreshed');
		expect(sent()).toEqual({
			host: 'vault.example',
			key: 'abcdef123456',
			keyLocation: 'https://vault.example/abcdef123456.txt',
			urlList: ['https://vault.example/', 'https://vault.example/emote/twitch/1']
		});
		expect(await submitNewPages()).toBe('fresh');

		state.paths = [...state.paths, '/badge/twitch/new/1'];
		expect(await submitNewPages()).toBe('refreshed');
		expect(sent(1).urlList).toEqual(['https://vault.example/badge/twitch/new/1']);
	});

	it('tries again after a failure', async () => {
		const { submitNewPages } = await load();
		requestOk.mockRejectedValueOnce(new Error('429'));

		await expect(submitNewPages()).rejects.toThrow('429');
		expect(await submitNewPages()).toBe('refreshed');
	});
});
