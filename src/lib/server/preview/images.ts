import { ProviderError, requestOk } from '#lib/server/http.ts';
import { prefersCdn, cdnImage } from '#lib/utils/images.ts';
import { setTimeout as wait } from 'node:timers/promises';
import { readFile } from 'node:fs/promises';
import { log } from '#lib/server/logger.ts';
import { createLru } from './lru';
import sharp from 'sharp';

const MAX_BYTES = 12 * 1024 * 1024;
const TIMEOUT = 20000;
/** ms a card waits for each image before it is drawn without it */
const DEADLINE = 5000;

/** ms between the frames of a card */
export const FRAME_TIME = 70;
export const MAX_FRAMES = 56;

/** PNG data URIs, one per frame at a constant pace */
export type Frames = string[];

const MB = 1024 * 1024;
const rememberFile = createLru<Buffer<ArrayBuffer>>(48 * MB, (file) => file.length);
const rememberFrames = createLru<Frames | null>(96 * MB, (frames) =>
	(frames ?? []).reduce((sum, frame) => sum + frame.length, 0)
);

async function download(url: string): Promise<Buffer<ArrayBuffer>> {
	if (new URL(url).protocol !== 'https:') throw new Error('Only https images are allowed');

	const res = await requestOk('Preview', url, { timeout: TIMEOUT, redirect: 'error' });
	const chunks: Uint8Array[] = [];
	let size = 0;

	for await (const chunk of res.body ?? []) {
		size += chunk.length;
		if (size > MAX_BYTES) throw new Error('The image is too big');
		chunks.push(chunk);
	}

	return Buffer.concat(chunks);
}

/** Images of this site, from the build or the repository */
async function readLocal(path: string): Promise<Buffer<ArrayBuffer>> {
	if (!/^\/images\/[\w~/-]+\.(?:png|svg)$/.test(path)) throw new ProviderError('Preview', 404);

	return readFile(`build/client${path}`).catch(() => readFile(`static${path}`));
}

const readSource = (source: string): Promise<Buffer<ArrayBuffer>> =>
	source.startsWith('/') ? readLocal(source) : download(source);

/** Addresses to try in order. 7TV goes through its cache first, like in the pages */
function sourcesOf(url: string): string[] {
	if (url.startsWith('/')) return [url];
	if (prefersCdn(url)) return [cdnImage(url), url];

	const { host, searchParams } = new URL(url);
	const original = host === 'wsrv.nl' ? searchParams.get('url') : null;
	return original ? [url, original] : [url];
}

/** The file, from the first address that answers */
export async function readImage<T>(
	url: string,
	read: (file: Buffer<ArrayBuffer>) => Promise<T>
): Promise<T> {
	let failure: unknown;
	for (const source of sourcesOf(url)) {
		try {
			return await read(await rememberFile(source, () => readSource(source)));
		} catch (err) {
			failure = err;
		}
	}
	throw failure;
}

export const toDataUri = (png: Buffer): string => `data:image/png;base64,${png.toString('base64')}`;

/** Page shown at each step of `FRAME_TIME` */
export function samplePages(delays: number[]): number[] {
	const times = delays.map((delay) => (delay <= 10 ? 100 : delay));
	const total = times.reduce((sum, time) => sum + time, 0);
	const frames = Math.min(MAX_FRAMES, Math.max(1, Math.round(total / FRAME_TIME)));

	let page = 0;
	let end = times[0];

	return Array.from({ length: frames }, (_, i) => {
		while (i * FRAME_TIME >= end && page < times.length - 1) end += times[++page];
		return page;
	});
}

/** Mean opacity, of 255, below which a frame looks empty */
const MIN_OPACITY = 8;

/** Page that stands for the whole animation, some start empty */
export async function stillPage(source: Buffer, pages: number): Promise<number> {
	if (pages === 1) return 0;
	const alpha = (await sharp(source).ensureAlpha().stats()).channels[3];
	return alpha.mean < MIN_OPACITY ? Math.floor(pages / 2) : 0;
}

async function decode(
	source: Buffer<ArrayBuffer>,
	maxSize: number,
	moving: boolean
): Promise<Frames> {
	const { pages = 1, delay } = await sharp(source).metadata();
	const size = { fit: 'inside', withoutEnlargement: true } as const;

	if (!moving || pages === 1 || !delay) {
		const page = await stillPage(source, pages);
		const still = sharp(source, { density: 288, page }).resize(maxSize, maxSize, size);
		return [toDataUri(await still.png().toBuffer())];
	}

	const sampled = samplePages(delay);
	const { data, info } = await sharp(source, { pages: sampled.at(-1)! + 1 })
		.resize(maxSize, maxSize, size)
		.ensureAlpha()
		.raw()
		.toBuffer({ resolveWithObject: true });

	const { width, channels } = info;
	const height = info.pageHeight ?? info.height;
	const bytes = width * height * channels;

	const images = new Map<number, Promise<string>>();
	for (const page of new Set(sampled)) {
		const pixels = data.subarray(page * bytes, (page + 1) * bytes);
		const image = sharp(pixels, { raw: { width, height, channels } }).png();
		images.set(page, image.toBuffer().then(toDataUri));
	}

	return Promise.all(sampled.map((page) => images.get(page)!));
}

const loadOnce = (url: string, maxSize: number, moving: boolean): Promise<Frames | null> =>
	rememberFrames(
		`${maxSize}:${moving}:${url}`,
		() =>
			readImage(url, (file) => decode(file, maxSize, moving)).catch((err) => {
				log.warn('Preview', `Could not load ${url}`, err);
				return null;
			}),
		(image) => image !== null
	);

/** `null` when the image can't be read in time */
export const loadImage = (url: string, maxSize: number, moving = false): Promise<Frames | null> =>
	Promise.race([loadOnce(url, maxSize, moving), wait(DEADLINE, null, { ref: false })]);
