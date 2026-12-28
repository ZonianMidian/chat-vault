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

const sent = () =>
	requestOk.mock.calls.map(([, url]) => Object.fromEntries(new URL(url).searchParams));

beforeEach(() => {
	requestOk.mockReset().mockResolvedValue(new Response());
	Object.assign(state, {
		key: 'abcdef123456',
		origin: 'https://vault.example',
		paths: ['/', '/emote/twitch/1'],
		store: new Set(['/'])
	});
});

describe('submitNewPages', () => {
	it('submits each new page once, on its own', async () => {
		const { submitNewPages } = await load();
		state.paths = [...state.paths, '/badge/twitch/new/1'];

		expect(await submitNewPages()).toBe('refreshed');
		expect(sent()).toEqual(
			['/emote/twitch/1', '/badge/twitch/new/1'].map((path) => ({
				url: `https://vault.example${path}`,
				key: 'abcdef123456',
				keyLocation: 'https://vault.example/abcdef123456.txt'
			}))
		);
		expect(await submitNewPages()).toBe('fresh');
		expect(requestOk).toHaveBeenCalledTimes(2);
	});

	it.each([
		['an empty Redis', new Set<string>()],
		['no Redis', null]
	])('does not submit the whole site with %s', async (_, store) => {
		const { submitNewPages } = await load();
		state.store = store;

		expect(await submitNewPages()).toBe('skipped');
		expect(requestOk).not.toHaveBeenCalled();

		state.paths = [...state.paths, '/badge/twitch/new/1'];
		expect(await submitNewPages()).toBe('refreshed');
		expect(requestOk).toHaveBeenCalledTimes(1);
	});

	it('leaves the rest of a long list for the next run', async () => {
		const { submitNewPages } = await load();
		state.paths = Array.from({ length: 15 }, (_, i) => `/emote/twitch/${i}`);

		await submitNewPages();
		expect(requestOk).toHaveBeenCalledTimes(10);
		await submitNewPages();
		expect(new Set(sent().map(({ url }) => url)).size).toBe(15);
	});

	it('goes on from the page that failed', async () => {
		const { submitNewPages } = await load();
		state.paths = ['/', '/api', '/emote'];
		requestOk.mockResolvedValueOnce(new Response()).mockRejectedValueOnce(new Error('429'));

		await expect(submitNewPages()).rejects.toThrow('429');
		expect(await submitNewPages()).toBe('refreshed');
		expect(sent().map(({ url }) => new URL(url).pathname)).toEqual([
			'/api',
			'/emote',
			'/emote'
		]);
	});
});
