import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { imageFileSizes } from './files';

vi.mock('../redis', () => ({ getRedis: () => null }));
vi.mock('../logger', () => ({
	log: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}));

let n = 0;
const url = () => `https://cdn.betterttv.net/emote/${++n}/3x.webp`;

beforeEach(() => vi.unstubAllGlobals());
afterEach(() => vi.unstubAllGlobals());

describe('image file sizes', () => {
	it('reads Content-Length from a HEAD request and caches it', async () => {
		const fetch = vi.fn(
			async () => new Response(null, { headers: { 'content-length': '917132' } })
		);
		vi.stubGlobal('fetch', fetch);

		const image = url();
		expect(await imageFileSizes('bttv', 'emote', [image])).toEqual([917132]);
		expect(await imageFileSizes('bttv', 'emote', [image])).toEqual([917132]);
		expect(fetch).toHaveBeenCalledTimes(1);
		expect(fetch).toHaveBeenCalledWith(image, expect.objectContaining({ method: 'HEAD' }));
	});

	it('falls back to the total of a one-byte range', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn(async (_url: string, init: RequestInit) =>
				init.method === 'HEAD'
					? new Response(null, { status: 405 })
					: new Response('x', {
							status: 206,
							headers: { 'content-range': 'bytes 0-0/5792' }
						})
			)
		);

		expect(await imageFileSizes('bttv', 'emote', [url()])).toEqual([5792]);
	});

	it('measures the body when the CDN ignores the range and sends no length', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn(async (_url: string, init: RequestInit) =>
				init.method === 'HEAD' ? new Response(null) : new Response(new Uint8Array(1234))
			)
		);

		const [size] = (await imageFileSizes('bttv', 'emote', [url()])) ?? [];
		expect(size).toBe(1234);
	});

	it('answers null per image on failure and never rejects', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => {
				throw new Error('offline');
			})
		);

		expect(await imageFileSizes('bttv', 'emote', [url(), 'blob:local'])).toEqual([null, null]);
	});

	it('leaves CDNs with CORS headers to the browser', async () => {
		const fetch = vi.fn();
		vi.stubGlobal('fetch', fetch);

		expect(await imageFileSizes('ffz', 'emote', [url()])).toBeNull();
		expect(await imageFileSizes('bttv', 'badge', [url()])).toBeNull();
		expect(fetch).not.toHaveBeenCalled();
	});
});
