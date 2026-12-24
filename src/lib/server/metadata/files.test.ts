import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { imageFileSizes, imageAnimated } from './files';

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

	it('answers null per image on failure and never rejects', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => {
				throw new Error('offline');
			})
		);

		expect(await imageFileSizes('bttv', 'emote', [url(), 'blob:local'])).toEqual([null, null]);
	});
});

describe('image animation', () => {
	it.each([
		['VP8X', 0x12, true],
		['VP8X', 16, false],
		['VP8L', 2, false]
	] as const)('reads %s flags %i once', async (chunk, flags, animated) => {
		const bytes = Buffer.alloc(21);
		bytes.write('RIFF');
		bytes.write('WEBP' + chunk, 8);
		bytes[20] = flags;
		const fetch = vi.fn(async (_url: string, init: RequestInit) => {
			expect(new Headers(init.headers).get('range')).toBe('bytes=0-524287');
			return new Response(bytes, { status: 206 });
		});
		vi.stubGlobal('fetch', fetch);
		const image = url();
		expect(await imageAnimated(image)).toBe(animated);
		expect(await imageAnimated(image)).toBe(animated);
		expect(fetch).toHaveBeenCalledTimes(1);
	});

	const png = (...chunks: string[]) =>
		Buffer.concat([
			Buffer.from('89504e470d0a1a0a', 'hex'),
			...chunks.map((type) => {
				const chunk = Buffer.alloc(16);
				chunk.writeUInt32BE(4);
				chunk.write(type, 4);
				return chunk;
			})
		]);

	it.each([
		[
			'compatible AVIF sequence',
			Buffer.from('000000186674797061766966000000006d69663161766973', 'hex'),
			true
		],
		['still AVIF', Buffer.from('00000010667479706176696600000000', 'hex'), false],
		[
			'APNG after metadata',
			Buffer.concat([
				png('IHDR'),
				Buffer.from('0000200069545874', 'hex'),
				Buffer.alloc(8196),
				png('acTL').subarray(8)
			]),
			true
		],
		['APNG', png('IHDR', 'acTL', 'IDAT'), true],
		['PNG', png('IHDR', 'IDAT', 'acTL'), false],
		['GIF', Buffer.from('GIF89a\0\0\0\0'), true],
		['JPEG', Buffer.from('ffd8ffe0', 'hex'), false]
	])(
		'reads %s from the file start, even when the range is ignored',
		async (_, bytes, animated) => {
			const body = Buffer.concat([bytes, Buffer.alloc(10_000)]);
			vi.stubGlobal(
				'fetch',
				vi.fn(async () => new Response(body))
			);
			expect(await imageAnimated(url())).toBe(animated);
		}
	);
});
