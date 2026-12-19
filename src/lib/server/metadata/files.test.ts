import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { imageFileSizes, webpAnimated } from './files';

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
		expect(await imageFileSizes('ffz', 'badge', [url()])).toBeNull();
		expect(fetch).not.toHaveBeenCalled();
	});

	it.each(['developer.svg', 'pro/test.webp'])(
		'measures all previews of %s in one request',
		async (file) => {
			const fetch = vi.fn(
				async () => new Response(null, { headers: { 'content-length': '1054' } })
			);
			vi.stubGlobal('fetch', fetch);
			const image = `https://cdn.betterttv.net/badges/${file}`;
			expect(await imageFileSizes('bttv', 'badge', [image, image, image])).toEqual([
				1054, 1054, 1054
			]);
			expect(fetch).toHaveBeenCalledTimes(1);
		}
	);
});

describe('WebP animation', () => {
	it.each([
		['VP8X', 2, true],
		['VP8X', 16, false],
		['VP8L', 2, false],
		['VP8 ', 2, false]
	] as const)('reads %s flags %i once', async (chunk, flags, animated) => {
		const bytes = Buffer.alloc(21);
		bytes.write('RIFF');
		bytes.write('WEBP' + chunk, 8);
		bytes[20] = flags;
		const fetch = vi.fn(async (_url: string, init: RequestInit) => {
			expect(new Headers(init.headers).get('range')).toBe('bytes=0-20');
			return new Response(bytes, { status: 206 });
		});
		vi.stubGlobal('fetch', fetch);
		const image = url();
		expect(await webpAnimated(image)).toBe(animated);
		expect(await webpAnimated(image)).toBe(animated);
		expect(fetch).toHaveBeenCalledTimes(1);
	});

	it('leaves motion unknown on missing or malformed files', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => new Response('invalid'))
		);
		expect(await webpAnimated(url())).toBeUndefined();
	});
});
