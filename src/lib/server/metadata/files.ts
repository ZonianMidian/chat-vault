import type { ImageKind } from '#lib/providers/types.ts';

import { getProvider } from '#lib/providers/index.ts';
import { policies, cached } from '../cache';
import { request } from '../http';
import { log } from '../logger';

/** ms per request, sizes are a detail, not worth the full upstream timeout */
const SIZE_TIMEOUT = 5000;

/** Pro badge catalogs omit motion. In extended WebP, bit 1 of the VP8X flags marks animation */
async function readWebpMotion(url: string): Promise<boolean> {
	const response = await request(url, { headers: { range: 'bytes=0-20' }, timeout: 1500 });
	if (!response.ok) {
		await response.body?.cancel();
		throw new Error(`${url} answered ${response.status}`);
	}
	const header = Buffer.from(await response.arrayBuffer());
	const chunk = header.toString('ascii', 12, 16);
	if (
		header.length >= 21 &&
		header.toString('ascii', 0, 4) === 'RIFF' &&
		header.toString('ascii', 8, 12) === 'WEBP'
	) {
		if (chunk === 'VP8X') return (header[20] & 2) !== 0;
		if (chunk === 'VP8 ' || chunk === 'VP8L') return false;
	}
	throw new Error(`Invalid WebP header at ${url}`);
}

export function webpAnimated(url: string): Promise<boolean | undefined> {
	return cached(`file-motion:${url}`, policies.files, () => readWebpMotion(url)).catch(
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
