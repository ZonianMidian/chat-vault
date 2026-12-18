import { describe, expect, it } from 'vitest';
import { publicText, etag } from './response';
import { gunzipSync } from 'node:zlib';

const small = JSON.stringify({ ok: true });
const large = JSON.stringify({ items: Array.from({ length: 500 }, (_, i) => `item-${i}`) });

const get = (headers: Record<string, string> = {}) =>
	new Request('http://localhost/api', { headers });

describe('publicText', () => {
	it('answers with a public, cacheable body and its ETag', async () => {
		const res = await publicText(get(), small, 'application/json', 60);

		expect(res.status).toBe(200);
		expect(await res.text()).toBe(small);
		expect(res.headers.get('ETag')).toBe(etag(small));
		expect(res.headers.get('Cache-Control')).toBe('public, max-age=60');
		expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
		expect(res.headers.get('Vary')).toBe('Accept-Encoding');
	});

	it.each([
		['the same tag', (tag: string) => tag],
		['a weak tag', (tag: string) => `W/${tag}`],
		['a list of tags', (tag: string) => `"other", ${tag}`],
		['a wildcard', () => '*']
	])('answers 304 for %s', async (_name, header) => {
		const res = await publicText(
			get({ 'If-None-Match': header(etag(small)) }),
			small,
			'application/json',
			60
		);

		expect(res.status).toBe(304);
		expect(res.body).toBeNull();
		expect(res.headers.get('ETag')).toBe(etag(small));
		expect(res.headers.get('Cache-Control')).toBe('public, max-age=60');
	});

	it('answers 200 when the tag changed', async () => {
		const res = await publicText(
			get({ 'If-None-Match': '"stale"' }),
			small,
			'application/json',
			60
		);
		expect(res.status).toBe(200);
	});

	it('compresses large bodies only for clients that accept gzip', async () => {
		const zipped = await publicText(
			get({ 'Accept-Encoding': 'br;q=1, gzip;q=0.5' }),
			large,
			'application/json',
			60
		);
		expect(zipped.headers.get('Content-Encoding')).toBe('gzip');
		expect(zipped.headers.get('ETag')).toBe(etag(large).replace(/"$/, '-gzip"'));
		expect(gunzipSync(Buffer.from(await zipped.arrayBuffer())).toString()).toBe(large);

		for (const header of ['identity', 'gzip;q=0', '']) {
			const plain = await publicText(
				get({ 'Accept-Encoding': header }),
				large,
				'application/json',
				60
			);
			expect(plain.headers.get('Content-Encoding')).toBeNull();
			expect(await plain.text()).toBe(large);
		}
	});

	it('answers 304 for the compressed variant without compressing again', async () => {
		const tag = etag(large).replace(/"$/, '-gzip"');
		const res = await publicText(
			get({ 'Accept-Encoding': 'gzip', 'If-None-Match': tag }),
			large,
			'application/json',
			60
		);
		expect(res.status).toBe(304);
	});
});
