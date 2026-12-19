import type { RequestEvent } from '@sveltejs/kit';

import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { load as loadChannels } from '../channel/search/+page.server';
import { ProviderError, RequestError } from '#lib/server/http.ts';
import { load as loadEmotes } from '../emote/search/+page.server';
import { GET as channelSearch } from './channel/search/+server';
import { GET as emoteSearch } from './emote/search/+server';
import { config } from '#lib/server/config.ts';
import { fallback } from './[...path]/+server';
import { endpoint } from './endpoint';

vi.mock('#lib/server/redis.ts', () => ({ getRedis: () => null }));
vi.mock('#lib/server/logger.ts', () => ({
	log: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}));

let address = 0;

function eventFor(
	method = 'GET',
	headers: Record<string, string> = {},
	path = '/api/test'
): RequestEvent {
	const ip = `198.51.100.${++address}`;
	const url = new URL(path, 'http://localhost');

	return {
		url,
		params: {},
		request: new Request(url, { method, headers }),
		getClientAddress: () => ip
	} as unknown as RequestEvent;
}

const body = async (res: Response) => res.json() as Promise<Record<string, unknown>>;

beforeEach(() => {
	vi.useFakeTimers({ now: 30_000 });
});

afterEach(() => {
	vi.useRealTimers();
});

describe('canonical search URLs', () => {
	it.each([
		['/api/emote/search', emoteSearch],
		['/api/channel/search', channelSearch]
	] as const)('redirects query to q on %s and preserves other parameters', async (path, get) => {
		const event = eventFor('GET', {}, `${path}?query=A%2BB+%26+C&tag=a&tag=b`);
		const response = await get(event);
		expect(response.status).toBe(308);
		expect(response.headers.get('Location')).toBe(`${path}?tag=a&tag=b&q=A%2BB+%26+C`);
		expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');

		const empty = await get(eventFor('GET', {}, `${path}?query=&sort=name-asc`));
		expect(empty.status).toBe(308);
		expect(empty.headers.get('Location')).toBe(`${path}?sort=name-asc&q=`);

		const repeated = await get(
			eventFor('GET', {}, `/vault${path}?query=first&query=second&tag=a&tag=b`)
		);
		expect(repeated.status).toBe(308);
		expect(repeated.headers.get('Location')).toBe(`/vault${path}?tag=a&tag=b&q=first`);
	});

	it.each(['/emote/search', '/channel/search'])(
		'redirects query to q on %s and gives an existing q priority',
		async (path) => {
			const url = new URL(`http://localhost${path}?query=Wave&sort=name-asc`);
			const load = () =>
				path === '/emote/search'
					? loadEmotes({ url } as Parameters<typeof loadEmotes>[0])
					: loadChannels({ url } as Parameters<typeof loadChannels>[0]);
			await expect(load()).rejects.toMatchObject({
				status: 308,
				location: `${path}?sort=name-asc&q=Wave`
			});
			url.searchParams.set('q', 'Existing');
			await expect(load()).rejects.toMatchObject({
				status: 308,
				location: `${path}?sort=name-asc&q=Existing`
			});
		}
	);
});

describe('endpoint', () => {
	it('answers JSON that any origin can read and nobody stores', async () => {
		const res = await endpoint(() => ({ ok: true }))(eventFor());

		expect(res.status).toBe(200);
		expect(await body(res)).toEqual({ ok: true });
		expect(res.headers.get('Cache-Control')).toBe('no-store');
		expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
	});

	it('does not allow cross-origin POSTs', async () => {
		const res = await endpoint(() => ({ ok: true }))(eventFor('POST'));
		expect(res.headers.get('Access-Control-Allow-Origin')).toBeNull();
	});

	it('caches public data and revalidates it with its ETag', async () => {
		const handler = endpoint(() => ({ ok: true }), { maxAge: 60 });
		const first = await handler(eventFor());
		const tag = first.headers.get('ETag')!;

		expect(first.headers.get('Cache-Control')).toBe('public, max-age=60');
		expect((await handler(eventFor('GET', { 'If-None-Match': tag }))).status).toBe(304);
	});

	it.each([
		[new RequestError(400, 'error.provider'), 400, 'Unsupported provider for this operation'],
		[new RequestError(400, 'status.400'), 400, 'Invalid request'],
		[new ProviderError('[7TV] Emote', 404), 404, 'Resource not found'],
		[new ProviderError('[7TV] Emote', 502), 503, 'Provider unavailable'],
		[new Error('secret details'), 500, 'Internal error']
	])('describes %o without leaking internals', async (error, status, message) => {
		const res = await endpoint(() => {
			throw error;
		})(eventFor());

		expect(res.status).toBe(status);
		expect(await body(res)).toEqual({ error: { status, message } });
		expect(res.headers.get('Cache-Control')).toBe('no-store');
	});

	it('limits each visitor and says when to retry', async () => {
		const handler = endpoint(() => ({ ok: true }), { budget: 'translate' });
		const event = eventFor('POST');

		for (let i = 0; i < config.limits.translate; i++) {
			expect((await handler(event)).status).toBe(200);
		}

		const res = await handler(event);
		expect(res.status).toBe(429);
		expect(await body(res)).toEqual({
			error: { status: 429, message: 'Too many requests, try again later' }
		});
		expect(res.headers.get('Retry-After')).toBe('30');
		expect(res.headers.get('RateLimit-Limit')).toBe(String(config.limits.translate));
		expect(res.headers.get('RateLimit-Remaining')).toBe('0');
		expect(res.headers.get('RateLimit-Reset')).toBe('30');
	});

	it('answers unknown API paths with a JSON 404', async () => {
		const res = await fallback(eventFor() as Parameters<typeof fallback>[0]);

		expect(res.status).toBe(404);
		expect(await body(res)).toEqual({
			error: { status: 404, message: 'Unknown endpoint. See /api for documentation.' }
		});
	});
});
