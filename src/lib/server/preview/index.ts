import type { PaintMotion, PaintStyle } from '#lib/utils/paints.ts';
import type { Paint } from '#lib/types/common.ts';
import type { Frames } from './images';
import type { Item } from './items';

import {
	drawChannelChat,
	drawSearchCard,
	drawImagesCard,
	drawPaintsCard,
	drawPaintCard,
	drawItemCard,
	drawSiteCard,
	ITEM_PADDING,
	SEARCH_TILE,
	type Tile,
	drawChat,
	drawable,
	fitName,
	CHAT,
	LOGO,
	TILE
} from './card';
import { FRAME_TIME, MAX_FRAMES, loadImage, readImage, toDataUri } from './images';
import { DEFAULT_ACCENT, vividColor, brighten, accentOf, isVivid } from './color';
import { providerLogo, providerName, providers } from '#lib/providers/index.ts';
import { paintFacts, type Fact, isoDate } from '#lib/facts.ts';
import { DEFAULT_PAINT_TEXT } from '#lib/utils/paints.ts';
import { markIcons, factIcon, isMark } from './icons';
import { ProviderError } from '#lib/server/http.ts';
import { createQueue } from '#lib/server/queue.ts';
import { MOVING_CARD, CARD } from '#lib/seo.ts';
import { etag } from '#lib/server/response.ts';
import { log } from '#lib/server/logger.ts';
import sharp, { type Sharp } from 'sharp';
import { stillProgress } from './paint';
import { createLru } from './lru';

const HOUR = 60 * 60;
const DAY = 24 * HOUR;
/** Seconds a card with missing images is kept */
const INCOMPLETE_AGE = 60;

const TEXTURE_SIZE = 360;
/** In a list of paints, with smaller names */
const LIST_TEXTURE_SIZE = 240;
const IMAGE_SIZE = 256;
const BLUR = 20;
const MAX_RUNNING = 2;

/** Name color on the dark theme */
const DEFAULT_COLOR = '#CDD6F4';

interface Preview {
	image: Uint8Array<ArrayBuffer>;
	type: 'image/png' | 'image/gif';
	complete: boolean;
	tag?: string;
}

const remember = createLru<Preview>(128 * 1024 * 1024, ({ image }) => image.length);
const queued = createQueue(MAX_RUNNING);

const keep = ({ complete }: Preview): boolean => complete;

const bytesOf = async (image: Sharp): Promise<Uint8Array<ArrayBuffer>> =>
	new Uint8Array(await image.toBuffer());

const toPng = (svg: string): Promise<Uint8Array<ArrayBuffer>> =>
	bytesOf(sharp(Buffer.from(svg)).png({ compressionLevel: 9 }));

function toResponse(preview: Preview, maxAge = DAY): Response {
	const { image, type, complete } = preview;
	preview.tag ??= etag(image);

	return new Response(image, {
		headers: {
			ETag: preview.tag,
			'Content-Type': type,
			'Cache-Control': `public, max-age=${complete ? maxAge : INCOMPLETE_AGE}`
		}
	});
}

const atFrame = (frames: Frames, frame: number): string => frames[frame % frames.length];

interface PaintFrames {
	frames: number;
	/** ms between frames */
	delay: number;
	/** Frame that shows the paint best on its own */
	best: number;
	styleAt: (frame: number) => PaintStyle;
}

/** A loop longer than the frame limit keeps its duration with slower frames */
function pace({ duration }: PaintMotion): Pick<PaintFrames, 'frames' | 'delay'> {
	const frames = Math.min(MAX_FRAMES, Math.max(2, Math.round(duration / FRAME_TIME)));
	return { frames, delay: Math.round(duration / frames) };
}

/** The paint with its textures inlined, `null` if one can't be loaded */
async function loadPaint(style: PaintStyle, size = TEXTURE_SIZE): Promise<PaintFrames | null> {
	const parts = await Promise.all(
		style.image.split(/(url\([^)]*\))/).map((part) => {
			const url = part.match(/^url\(["']?(.*?)["']?\)$/)?.[1];
			return url ? loadImage(url, size, true) : part;
		})
	);
	if (parts.includes(null)) return null;

	const textures = parts.filter((part) => Array.isArray(part));
	const timing = style.motion
		? pace(style.motion)
		: { frames: Math.max(1, ...textures.map(({ length }) => length)), delay: FRAME_TIME };

	// The one with the most detail: shines cross the name in a few frames and leave the rest empty
	const detail = Array.from({ length: timing.frames }, (_, frame) =>
		textures.reduce((sum, texture) => sum + atFrame(texture, frame).length, 0)
	);

	return {
		...timing,
		best: style.motion
			? Math.floor(stillProgress(style.motion) * timing.frames) % timing.frames
			: detail.indexOf(Math.max(...detail)),
		styleAt: (frame) => ({
			...style,
			image: (parts as (string | Frames)[])
				.map((part) => (typeof part === 'string' ? part : `url("${atFrame(part, frame)}")`))
				.join('')
		})
	};
}

/** `draw` gives the SVG of each frame */
async function toGif(
	{ frames, delay }: Pick<PaintFrames, 'frames' | 'delay'>,
	{ width, height, drawnWidth }: Canvas,
	draw: (frame: number) => Promise<string>
): Promise<Uint8Array<ArrayBuffer>> {
	const drawFrame = async (frame: number): Promise<Buffer> =>
		sharp(Buffer.from(await draw(frame)), { density: (72 * width) / drawnWidth })
			.resize(width, height, { fit: 'fill' })
			.removeAlpha()
			.raw()
			.toBuffer();

	const pages = await Promise.all(Array.from({ length: frames }, (_, i) => drawFrame(i)));

	return bytesOf(
		sharp(Buffer.concat(pages), {
			raw: { width, height: height * frames, channels: 3, pageHeight: height }
		}).gif({ loop: 0, delay, effort: 1, dither: 0.5, interFrameMaxError: 6 })
	);
}

interface Canvas {
	width: number;
	height: number;
	drawnWidth: number;
}

/** GIFs are smaller than the still cards */
const cardCanvas: Canvas = { ...MOVING_CARD, drawnWidth: CARD.width };
const cardSize = (size: number, moving: boolean): number =>
	moving ? Math.ceil((size * MOVING_CARD.width) / CARD.width) : size;

/** The first frame, with an extra byte that makes it different to any other image */
function slotOf(frames: Frames, index: number): string {
	const file = Buffer.from(frames[0].slice(frames[0].indexOf(',') + 1), 'base64');
	return toDataUri(Buffer.concat([file, Buffer.from([index])]));
}

/**
 * A drawing with images that may move. It is laid out once, then each frame puts its images in
 * their place
 */
const renderImages = (
	images: Frames[],
	canvas: Canvas,
	draw: (images: string[]) => Promise<string>
): Promise<Pick<Preview, 'image' | 'type'>> =>
	queued(async () => {
		const frames = Math.max(1, ...images.map(({ length }) => length));
		if (frames === 1) {
			return {
				image: await toPng(await draw(images.map(([still]) => still))),
				type: 'image/png'
			};
		}

		const slots = images.map(slotOf);
		const svg = await draw(slots);
		const image = await toGif({ frames, delay: FRAME_TIME }, canvas, async (frame) =>
			images.reduce(
				(drawing, image, i) => drawing.replaceAll(slots[i], atFrame(image, frame)),
				svg
			)
		);
		return { image, type: 'image/gif' };
	});

const stillOf = ({ motion }: PaintStyle): number => (motion ? stillProgress(motion) : 0.5);

/** What the cards say about an item, besides its name and images */
async function labelsOf(provider: string, facts: Fact[], accent: string) {
	const [logo] = await logoImage(provider);

	return {
		provider: { name: providerName(provider), logo },
		facts: facts
			.filter((fact) => !isMark(fact))
			.flatMap(({ kind, text, date }) => {
				const icon = factIcon(kind, accent);
				return icon ? [{ icon, text: date ? isoDate(date) : drawable(text ?? '') }] : [];
			}),
		marks: markIcons(facts),
		accent
	};
}

interface PaintOptions {
	/** Text of a shared link, the name of the paint without it */
	text?: string | null;
	color?: string | null;
	moving?: boolean;
}

export async function previewPaint(
	paint: Paint,
	{ text, color, moving = false }: PaintOptions = {}
): Promise<Response> {
	const title = drawable(paint.name);
	const name = text || title || DEFAULT_PAINT_TEXT;
	const base = { name, title: name === title ? null : title, color: color ?? DEFAULT_COLOR };
	const facts = paintFacts(paint).flat();

	const render = async (): Promise<Preview> => {
		const accent = await accentFor({ color: vividColor(paint.style.image), image: null });
		const [fontSize, loaded, labels] = await Promise.all([
			fitName(name),
			loadPaint(paint.style),
			labelsOf(paint.provider, facts, accent)
		]);
		if (!loaded) throw new ProviderError('Preview', 502);
		const content = { ...base, ...labels, fontSize };

		return queued(async () => {
			if (moving && loaded.frames > 1) {
				// Some chats only show the first frame
				const image = await toGif(loaded, cardCanvas, (step) => {
					const frame = (step + loaded.best) % loaded.frames;
					return drawPaintCard({
						...content,
						paint: loaded.styleAt(frame),
						progress: frame / loaded.frames
					});
				});
				return { image, type: 'image/gif', complete: true };
			}

			const svg = await drawPaintCard({
				...content,
				paint: loaded.styleAt(loaded.best),
				progress: stillOf(paint.style)
			});
			return { image: await toPng(svg), type: 'image/png', complete: true };
		});
	};

	const key = JSON.stringify(['paint', moving, base, paint.provider, paint.style, facts]);
	return toResponse(await remember(key, render, keep), HOUR);
}

interface SharedPaint {
	name: string;
	style: PaintStyle;
	provider: string;
}

/** Names with their paints and the logos of their providers. Each paint keeps its own pace */
export async function previewPaints(
	key: string,
	paints: SharedPaint[],
	{ moving, maxAge }: { moving: boolean; maxAge: number }
): Promise<Response> {
	const render = async (): Promise<Preview> => {
		const [styles, logos] = await Promise.all([
			Promise.all(paints.map(({ style }) => loadPaint(style, LIST_TEXTURE_SIZE))),
			Promise.all(paints.map(({ provider }) => logoImage(provider)))
		]);
		const names = styles.flatMap((loaded, i) =>
			loaded ? [{ loaded, name: drawable(paints[i].name), logo: logos[i][0] }] : []
		);
		if (!names.length) throw new ProviderError('Preview', 502);

		const drawAt = (time: number): Promise<string> =>
			drawPaintsCard(
				names.map(({ loaded, name, logo }) => {
					const { frames, delay, best, styleAt } = loaded;
					const frame = (Math.floor(time / delay) + best) % frames;
					return {
						name,
						logo,
						color: DEFAULT_COLOR,
						paint: styleAt(frame),
						progress: frame / frames
					};
				})
			);

		const complete = names.length === paints.length;
		const durations = names.map(({ loaded: { frames, delay } }) =>
			frames > 1 ? frames * delay : 0
		);
		const frames = Math.min(MAX_FRAMES, Math.round(Math.max(...durations) / FRAME_TIME));

		return queued(async () => {
			if (!moving || frames < 2) {
				return { image: await toPng(await drawAt(0)), type: 'image/png', complete };
			}
			const image = await toGif({ frames, delay: FRAME_TIME }, cardCanvas, (frame) =>
				drawAt(frame * FRAME_TIME)
			);
			return { image, type: 'image/gif', complete };
		});
	};

	return toResponse(await remember(`paints:${moving}:${key}`, render, keep), maxAge);
}

export interface SharedImage {
	image: string;
	/** Provider whose logo goes on the image */
	badge?: string;
}

/** The images that load, as big as the card needs, and the logos that go on them */
async function loadTiles(images: SharedImage[], size: number, moving: boolean) {
	const [loaded, logos] = await Promise.all([
		Promise.all(images.map(({ image }) => loadImage(image, cardSize(size, moving), moving))),
		Promise.all(images.map(({ badge }) => (badge ? logoImage(badge) : [])))
	]);
	const ready = loaded.flatMap((frames, i) => (frames ? [{ frames, badge: logos[i][0] }] : []));

	return {
		frames: ready.map(({ frames }) => frames),
		tilesOf: (stills: string[]): Tile[] =>
			stills.map((image, i) => ({ image, badge: ready[i].badge })),
		complete: ready.length > 0 && ready.length === images.length
	};
}

export async function previewImages(
	key: string,
	images: SharedImage[],
	{ moving, maxAge = DAY }: { moving: boolean; maxAge?: number }
): Promise<Response> {
	const render = async (): Promise<Preview> => {
		const { frames, tilesOf, complete } = await loadTiles(images, TILE, moving);
		if (!frames.length) throw new ProviderError('Preview', 502);

		const drawn = await renderImages(frames, cardCanvas, (stills) =>
			drawImagesCard(tilesOf(stills))
		);
		return { ...drawn, complete };
	};

	return toResponse(await remember(`images:${moving}:${key}`, render, keep), maxAge);
}

const logoFiles = import.meta.glob<string>('../../../../static/logos/*.svg', {
	query: '?raw',
	import: 'default',
	eager: true
});

async function logoImage(id: string): Promise<string[]> {
	const file = Object.entries(logoFiles).find(([path]) => path.endsWith(providerLogo(id)))?.[1];
	if (!file) return [];

	const size = { fit: 'contain', background: '#0000' } as const;
	// The dark logo of FrankerFaceZ would not show on the background
	const visible = file.replace('#271f3e', DEFAULT_COLOR);
	const png = await sharp(Buffer.from(visible), { density: 288 })
		.resize(LOGO * 2, LOGO * 2, size)
		.png()
		.toBuffer();
	return [`data:image/png;base64,${png.toString('base64')}`];
}

export async function previewSite(): Promise<Response> {
	const render = async (): Promise<Preview> => {
		const logos = await Promise.all(providers.map(({ id }) => logoImage(id)));
		return {
			image: await toPng(await drawSiteCard(logos.flat())),
			type: 'image/png',
			complete: true
		};
	};

	return toResponse(await remember('site', render, keep));
}

/** One image as PNG, blurred if nobody approved it, for link previews that can't show the file */
export async function previewImage(url: string, blur = false): Promise<Response> {
	const render = async (): Promise<Preview> => {
		const png = await readImage(url, (file) => {
			const image = sharp(file, { density: 288 }).resize(IMAGE_SIZE, IMAGE_SIZE, {
				fit: 'contain',
				background: '#0000'
			});
			return bytesOf((blur ? image.blur(BLUR) : image).png());
		});
		return {
			image: png,
			type: 'image/png',
			complete: true
		};
	};

	try {
		return toResponse(await remember(`image:${blur}:${url}`, render, keep));
	} catch (err) {
		if (err instanceof ProviderError) throw err;
		log.warn('Preview', `Could not convert ${url}`, err);
		throw new ProviderError('Preview', 502);
	}
}

const CARD_IMAGE = 320;
const CHAT_IMAGE = 192;
const STRIP_IMAGE = 150;

/** With space around it, the blur would end at the edges of the image */
async function blurred(image: string, radius: number): Promise<string> {
	const file = Buffer.from(image.slice(image.indexOf(',') + 1), 'base64');
	const { width, height } = await sharp(file).metadata();
	const size = Math.max(width, height);
	const x = Math.round((size * (1 + 2 * ITEM_PADDING) - width) / 2);
	const y = Math.round((size * (1 + 2 * ITEM_PADDING) - height) / 2);

	const padded = await sharp(file)
		.ensureAlpha()
		.extend({ left: x, right: x, top: y, bottom: y, background: '#0000' })
		.png()
		.toBuffer();
	return toDataUri(await sharp(padded).blur(radius).png().toBuffer());
}

async function loadShowcase(images: string[], moving: boolean): Promise<Frames[]> {
	const loaded = await Promise.all(
		images.map((image) => loadImage(image, cardSize(STRIP_IMAGE, moving), moving))
	);
	return loaded.filter((frames) => frames !== null);
}

/** Color of an item, for its cards and the border of its embed */
export async function accentFor({ color, image }: Pick<Item, 'color' | 'image'>): Promise<string> {
	if (color && isVivid(color)) return brighten(color);

	const frames = image ? await loadImage(image, CARD_IMAGE) : null;
	return frames ? accentOf(frames[0]) : DEFAULT_ACCENT;
}

/** Image, name and facts of an item. `moving` animates its images */
export async function previewItem(item: Item, moving: boolean): Promise<Response> {
	const { kind, hidden, image } = item;
	const facts = item.facts.flat();
	const mosaic = kind === 'set' && item.images.length > 0;
	if (!mosaic && !image) return previewSite();

	const render = async (): Promise<Preview> => {
		const accent = await accentFor(item);
		const [main, showcase, labels] = await Promise.all([
			image && !mosaic ? loadImage(image, cardSize(CARD_IMAGE, moving), moving) : null,
			loadShowcase(item.images, moving),
			labelsOf(item.provider, facts, accent)
		]);
		if (mosaic ? !showcase.length : !main) throw new ProviderError('Preview', 502);

		const radius = cardSize(BLUR, moving);
		const shown =
			main && hidden ? await Promise.all(main.map((frame) => blurred(frame, radius))) : main;
		const frames = shown ? [shown, ...showcase] : showcase;

		const drawn = await renderImages(frames, cardCanvas, (stills) =>
			drawItemCard({
				name: drawable(item.name),
				images: mosaic ? stills : stills.slice(0, 1),
				round: kind === 'channel',
				padded: hidden,
				strip: mosaic ? [] : stills.slice(1),
				...labels
			})
		);
		return { ...drawn, complete: showcase.length === item.images.length };
	};

	const { provider, name, images } = item;
	const key = ['card', moving, kind, provider, name, image, hidden, images, facts];
	return toResponse(await remember(JSON.stringify(key), render, keep), HOUR);
}

/** How an emote or a badge looks in a chat, moving if it does. For channels, some of its emotes */
export async function previewChat(item: Item, moving: boolean): Promise<Response> {
	const drawn = item.kind === 'channel' ? item.images.length : item.image && !item.hidden;
	if (!drawn) throw new ProviderError('Preview', 404);

	const canvas = { ...CHAT, drawnWidth: CHAT.width };

	const render = async (): Promise<Preview> => {
		if (item.kind === 'channel') {
			const strip = await loadShowcase(item.images, moving);
			if (!strip.length) throw new ProviderError('Preview', 502);

			const complete = strip.length === item.images.length;
			return { ...(await renderImages(strip, canvas, drawChannelChat)), complete };
		}

		const [frames, accent] = await Promise.all([
			item.image ? loadImage(item.image, CHAT_IMAGE, moving) : null,
			accentFor(item)
		]);
		if (!frames) throw new ProviderError('Preview', 502);

		const drawn = await renderImages([frames], canvas, ([image]) =>
			drawChat({ image, badge: item.kind === 'badge', accent })
		);
		return { ...drawn, complete: true };
	};

	const key = JSON.stringify(['chat', moving, item.kind, item.name, item.image, item.images]);
	return toResponse(await remember(key, render, keep));
}

/** Name of the site, what people look at these days and where the search looks */
export async function previewSearch(
	key: string,
	getExamples: () => Promise<SharedImage[]>,
	{
		providers: ids,
		round,
		moving,
		maxAge
	}: { providers: readonly string[]; round: boolean; moving: boolean; maxAge: number }
): Promise<Response> {
	const render = async (): Promise<Preview> => {
		const [{ frames, tilesOf, complete }, logos] = await Promise.all([
			getExamples().then((examples) => loadTiles(examples, SEARCH_TILE, moving)),
			Promise.all(ids.map(logoImage))
		]);

		const drawn = await renderImages(frames, cardCanvas, (stills) =>
			drawSearchCard({ tiles: tilesOf(stills), logos: logos.flat(), round })
		);
		return { ...drawn, complete };
	};

	return toResponse(await remember(`search:${moving}:${key}`, render, keep), maxAge);
}
