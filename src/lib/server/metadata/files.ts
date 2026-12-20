import type { ImageKind } from '#lib/providers/types.ts';

import { getProvider } from '#lib/providers/index.ts';
import { policies, cached } from '../cache';
import { request } from '../http';
import { log } from '../logger';

/** ms per request, sizes are a detail, not worth the full upstream timeout */
const SIZE_TIMEOUT = 5000;

/** Enough for the WebP VP8X flags, the PNG chunks before `IDAT` and the GIF loop extension */
const HEADER_BYTES = 4096;

async function readHeader(url: string): Promise<Buffer> {
	const response = await request(url, {
		headers: { range: `bytes=0-${HEADER_BYTES - 1}` },
		timeout: 1500
	});
	if (!response.ok || !response.body) {
		await response.body?.cancel();
		throw new Error(`${url} answered ${response.status}`);
	}
	// A CDN that ignores the range sends the whole file, only its start is read
	const chunks: Uint8Array[] = [];
	let length = 0;
	const reader = response.body.getReader();
	while (length < HEADER_BYTES) {
		const { done, value } = await reader.read();
		if (done) break;
		chunks.push(value);
		length += value.length;
	}
	await reader.cancel();
	return Buffer.concat(chunks).subarray(0, HEADER_BYTES);
}

/** In extended WebP, bit 1 of the VP8X flags marks animation */
function webpMotion(header: Buffer): boolean | null {
	const chunk = header.toString('ascii', 12, 16);
	if (chunk === 'VP8X' && header.length >= 21) return (header[20] & 2) !== 0;
	if (chunk === 'VP8 ' || chunk === 'VP8L') return false;
	return null;
}

/** APNG declares `acTL` before the first `IDAT` */
function pngMotion(header: Buffer): boolean | null {
	for (let offset = 8; offset + 8 <= header.length;) {
		const type = header.toString('ascii', offset + 4, offset + 8);
		if (type === 'acTL') return true;
		if (type === 'IDAT') return false;
		offset += 12 + header.readUInt32BE(offset);
	}
	return null;
}

/** Looping GIFs carry the NETSCAPE2.0 or ANIMEXTS1.0 application extension before the frames */
const gifMotion = (header: Buffer): boolean =>
	header.includes('NETSCAPE2.0', 0, 'ascii') || header.includes('ANIMEXTS1.0', 0, 'ascii');

async function readMotion(url: string): Promise<boolean> {
	const header = await readHeader(url);
	let motion: boolean | null = null;
	if (header.toString('ascii', 0, 4) === 'RIFF' && header.toString('ascii', 8, 12) === 'WEBP')
		motion = webpMotion(header);
	else if (header.toString('hex', 0, 8) === '89504e470d0a1a0a') motion = pngMotion(header);
	else if (/^GIF8[79]a$/.test(header.toString('ascii', 0, 6))) motion = gifMotion(header);
	else if (header.toString('ascii', 4, 8) === 'ftyp' && header.length >= 12)
		motion = header.toString('ascii', 8, 12) === 'avis';
	else if (/^\xff\xd8/.test(header.toString('latin1', 0, 2))) motion = false;

	if (motion === null) throw new Error(`Unknown image format at ${url}`);
	return motion;
}

/**
 * Whether an image file is animated, from its own bytes: the extension can't tell a still WebP
 * from an animated one. `undefined` when the file can't be read
 */
export function imageAnimated(url: string): Promise<boolean | undefined> {
	return cached(`file-motion:${url}`, policies.files, () => readMotion(url)).catch(
		(err: unknown) => {
			log.debug('Files', `No animation data for ${url}`, err);
			return undefined;
		}
	);
}

const bytes = (value: null | string | undefined): null | number => {
	const count = Number(value);
	return value && Number.isSafeInteger(count) && count > 0 ? count : null;
};

/** `Content-Length` of a HEAD, else the total of a one-byte range, else the downloaded body */
async function measure(url: string): Promise<number> {
	const head = await request(url, { method: 'HEAD', timeout: SIZE_TIMEOUT });
	const length = head.ok ? bytes(head.headers.get('content-length')) : null;
	if (length) return length;

	const res = await request(url, { headers: { range: 'bytes=0-0' }, timeout: SIZE_TIMEOUT });
	if (res.status === 206) {
		await res.body?.cancel();
		const total = bytes(res.headers.get('content-range')?.split('/')[1]);
		if (total) return total;
	} else if (res.ok) {
		const total = bytes(res.headers.get('content-length'));
		if (total) {
			await res.body?.cancel();
			return total;
		}
		return (await res.arrayBuffer()).byteLength;
	} else {
		await res.body?.cancel();
	}

	throw new Error(`${url} answered ${res.status} without a size`);
}

function fileSize(url: string): Promise<null | number> {
	if (!/^https?:\/\//i.test(url)) return Promise.resolve(null);

	return cached(`file-size:${url}`, policies.files, () => measure(url)).catch((err: unknown) => {
		log.debug('Files', `No size for ${url}`, err);
		return null;
	});
}

/**
 * Sizes in bytes of images whose CDN sends no CORS headers (`images.noCors`): the browser can't
 * read them, and the wsrv.nl copy it reads instead is re-encoded. `null` when the browser can
 * measure the files itself. Never rejects
 */
export async function imageFileSizes(
	provider: string,
	kind: ImageKind,
	images: string[]
): Promise<(null | number)[] | null> {
	if (!getProvider(provider)?.images?.noCors?.includes(kind)) return null;

	return Promise.all(images.map(fileSize));
}
