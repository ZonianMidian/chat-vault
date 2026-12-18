import { promisify } from 'node:util';
import { hash } from 'node:crypto';
import { gzip } from 'node:zlib';

const compress = promisify(gzip);
/** Bytes, below this gzip is not worth it */
const MIN_SIZE = 4096;

export const etag = (body: string | Uint8Array): string => `"${hash('sha256', body)}"`;

function acceptsGzip(header: string | null): boolean {
	const ranges = (header ?? '').split(',').map((range) => {
		const [name, ...params] = range.trim().toLowerCase().split(';');
		const quality = params.map((param) => param.trim()).find((param) => param.startsWith('q='));
		return { name: name.trim(), q: quality ? Number(quality.slice(2)) : 1 };
	});
	const match =
		ranges.find(({ name }) => name === 'gzip') ?? ranges.find(({ name }) => name === '*');
	return !!match && match.q > 0 && match.q <= 1;
}

/** Weak comparison (RFC 9110), so tags weakened by proxies still match */
function isFresh(header: string | null, tag: string): boolean {
	if (!header) return false;
	if (header.trim() === '*') return true;
	return header.split(',').some((value) => value.trim().replace(/^W\//, '') === tag);
}

export async function publicText(
	request: Request,
	body: string,
	type: string,
	maxAge: number
): Promise<Response> {
	const zipped =
		Buffer.byteLength(body) >= MIN_SIZE && acceptsGzip(request.headers.get('accept-encoding'));
	// One tag per encoding, or a cache could serve gzip to a client that refused it
	const tag = zipped ? etag(body).replace(/"$/, '-gzip"') : etag(body);
	const headers = new Headers({
		ETag: tag,
		'Access-Control-Allow-Origin': '*',
		'Access-Control-Expose-Headers': 'ETag',
		'Cache-Control': `public, max-age=${maxAge}`,
		Vary: 'Accept-Encoding'
	});

	// Checked here because SvelteKit only compares a single tag
	if (isFresh(request.headers.get('if-none-match'), tag)) {
		return new Response(null, { status: 304, headers });
	}

	headers.set('Content-Type', type);
	if (!zipped) return new Response(body, { headers });

	headers.set('Content-Encoding', 'gzip');
	return new Response(await compress(body, { level: 1 }), { headers });
}
