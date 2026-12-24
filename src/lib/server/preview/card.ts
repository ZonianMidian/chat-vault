import type { PaintStyle } from '#lib/utils/paints.ts';

import latinExt from '@fontsource/inter/files/inter-latin-ext-700-normal.woff?inline';
import cyrillic from '@fontsource/inter/files/inter-cyrillic-700-normal.woff?inline';
import greek from '@fontsource/inter/files/inter-greek-700-normal.woff?inline';
import latin from '@fontsource/inter/files/inter-latin-700-normal.woff?inline';
import logo from '../../../../static/favicon-96x96.png?inline';
import { paintStyle, type Style } from './paint';
import { SITE_NAME, CARD } from '#lib/seo.ts';
import { jsx } from 'satori/jsx/jsx-runtime';
import satori, { type Font } from 'satori';

const { width: WIDTH, height: HEIGHT } = CARD;
const CONTENT_WIDTH = 1080;
const MAX_FONT_SIZE = 150;
const LIST_FONT_SIZE = 58;
const LIST_LOGO = 40;

export const TILE = 176;
export const LOGO = 72;

/** Colors of the dark theme */
const colors = { background: '#1e1e2e', mantle: '#181825', surface: '#313244', text: '#cdd6f4' };

const fonts: Font[] = [latin, latinExt, greek, cyrillic].map((font) => ({
	name: 'Inter',
	data: Buffer.from(font.slice(font.indexOf(',') + 1), 'base64'),
	weight: 700
}));

/** What the fonts can draw, emoji and other scripts would come out as empty boxes */
export const drawable = (text: string): string =>
	text
		.replace(/[^\u0020-\u024f\u0370-\u03ff\u0400-\u045f]/g, '')
		.replace(/\s+/g, ' ')
		.trim();

export interface PaintedName {
	name: string;
	color: string;
	paint: PaintStyle;
	fontSize: number;
	/** Position in the loop of the paint, from 0 to 1 */
	progress: number;
}

/** The font would draw `4x0` as `4×0`, which changes names */
const text: Style = { fontFamily: 'Inter', fontVariantLigatures: 'none' };

const box = (style: Style, children?: unknown) =>
	jsx('div', { style: { display: 'flex', ...style }, children });

const picture = (src: string, height: number, width = height) =>
	jsx('img', { src, width, height, style: { objectFit: 'contain', flexShrink: 0 } });

/** Largest size that keeps the name in one line */
export async function fitName(name: string, space = CONTENT_WIDTH): Promise<number> {
	const svg = await satori(box({ ...text, fontSize: 100, whiteSpace: 'nowrap' }, name), {
		height: 200,
		fonts
	});
	const width = Number(svg.match(/width="([\d.]+)"/)?.[1]);

	return Math.min(MAX_FONT_SIZE, Math.floor((space / width) * 100));
}

const drawName = ({ name, color, paint, fontSize, progress }: PaintedName) =>
	box(
		{
			fontSize,
			lineHeight: 1.25,
			whiteSpace: 'nowrap',
			...paintStyle(paint, color, fontSize, progress)
		},
		name
	);

const brand = () =>
	box(
		{
			position: 'absolute',
			bottom: 32,
			alignItems: 'center',
			gap: 14,
			fontSize: 28,
			color: colors.text,
			opacity: 0.8
		},
		[picture(logo, 48), SITE_NAME]
	);

function drawPage(children: unknown, style: Style = {}): Promise<string> {
	const page = box(
		{
			width: WIDTH,
			height: HEIGHT,
			flexDirection: 'column',
			alignItems: 'center',
			justifyContent: 'center',
			backgroundColor: colors.background,
			...text,
			...style
		},
		children
	);

	return satori(page, { width: WIDTH, height: HEIGHT, fonts });
}

const grid = (gap: number, children: unknown[]) =>
	box(
		{
			width: CONTENT_WIDTH,
			flexWrap: 'wrap',
			justifyContent: 'center',
			alignItems: 'center',
			gap,
			marginBottom: 56
		},
		children
	);

export interface Tile {
	image: string;
	/** Logo of its provider, in a corner */
	badge?: string;
}

const drawTile = ({ image, badge }: Tile, size: number, radius: number) =>
	box({ position: 'relative' }, [
		box({ borderRadius: radius, overflow: 'hidden' }, picture(image, size)),
		...(badge
			? [
					box(
						{
							position: 'absolute',
							right: -6,
							bottom: -6,
							padding: 7,
							borderRadius: 14,
							backgroundColor: colors.background
						},
						picture(badge, 34)
					)
				]
			: [])
	]);

export const drawImagesCard = (tiles: Tile[]): Promise<string> =>
	drawPage([
		grid(
			32,
			tiles.map((tile) => drawTile(tile, TILE, TILE / 8))
		),
		brand()
	]);

interface ListedPaint extends Omit<PaintedName, 'fontSize'> {
	/** Of its provider */
	logo?: string;
}

export const drawPaintsCard = (names: ListedPaint[]): Promise<string> =>
	drawPage([
		grid(
			44,
			names.map(({ logo, ...name }) =>
				box({ alignItems: 'center', gap: 16 }, [
					...(logo ? [picture(logo, LIST_LOGO)] : []),
					drawName({ ...name, fontSize: LIST_FONT_SIZE })
				])
			)
		),
		brand()
	]);

export const drawSiteCard = (logos: string[]): Promise<string> =>
	drawPage(
		box({ flexDirection: 'column', alignItems: 'center', gap: 64 }, [
			box({ alignItems: 'center', gap: 44, fontSize: 120, color: colors.text }, [
				picture(logo, 220),
				SITE_NAME
			]),
			box(
				{ gap: 40 },
				logos.map((image) => picture(image, LOGO))
			)
		])
	);

const FACT_FONT_SIZE = 30;
const MARK = 36;
const MIN_NAME = 48;
const MAX_NAME = 92;
const NAME_WIDTH = 580;
const FACTS = 6;

interface Labels {
	provider: { name: string; logo?: string };
	facts: { icon: string; text: string }[];
	/** Icons for the corner */
	marks: string[];
	accent: string;
}

export interface ItemCardContent extends Labels {
	name: string;
	/** One image, or some of a set */
	images: string[];
	/** Channels show their avatar in a circle */
	round: boolean;
	/** The image already has space around it */
	padded: boolean;
	/** More images, below the facts */
	strip: string[];
}

/** Longest line of a name in the space next to the image */
async function fitTitle(name: string): Promise<number> {
	const size = await fitName(name, NAME_WIDTH);
	return Math.min(MAX_NAME, Math.max(MIN_NAME, size));
}

const drawFact = ({ icon, text }: { icon: string; text: string }) =>
	box(
		{
			alignItems: 'center',
			gap: 12,
			height: 54,
			padding: text ? '0 20px 0 16px' : '0 13px',
			borderRadius: 16,
			backgroundColor: colors.surface,
			fontSize: FACT_FONT_SIZE,
			color: colors.text
		},
		[picture(icon, 28), ...(text ? [text] : [])]
	);

const drawFacts = (facts: Labels['facts']) =>
	box({ flexWrap: 'wrap', gap: 12 }, facts.slice(0, FACTS).map(drawFact));

const drawProvider = ({ provider, accent }: Labels) =>
	box({ alignItems: 'center', gap: 16, fontSize: 34, color: accent }, [
		...(provider.logo ? [picture(provider.logo, 44)] : []),
		provider.name
	]);

/** In a column at the top right, like in the pages */
const drawMarks = (icons: string[], offset: number) =>
	icons.length
		? [
				box(
					{
						position: 'absolute',
						top: offset,
						right: offset,
						flexDirection: 'column',
						gap: 10,
						padding: 8,
						borderRadius: 16,
						backgroundColor: `${colors.mantle}cc`
					},
					icons.map((icon) => picture(icon, MARK))
				)
			]
		: [];

const ITEM_TILE = 380;
const ITEM_IMAGE = 280;
/** Space around an image, relative to its size, that makes it fill its tile */
export const ITEM_PADDING = (ITEM_TILE / ITEM_IMAGE - 1) / 2;

const MOSAIC = 312;
const MOSAIC_GAP = 18;
const MOSAIC_IMAGES = 9;

/** Up to three rows of three */
function drawMosaic(images: string[]) {
	const shown = images.slice(0, MOSAIC_IMAGES);
	const columns = Math.ceil(Math.sqrt(shown.length));
	const size = Math.floor((MOSAIC - MOSAIC_GAP * (columns - 1)) / columns);

	return box(
		{ width: MOSAIC, flexWrap: 'wrap', justifyContent: 'center', gap: MOSAIC_GAP },
		shown.map((image) => picture(image, size))
	);
}

export async function drawItemCard(item: ItemCardContent): Promise<string> {
	const { round, padded, accent, strip, images, marks } = item;
	const mosaic = images.length > 1;
	const fontSize = item.name ? await fitTitle(item.name) : 0;

	const tile = box(
		{
			position: 'relative',
			width: ITEM_TILE,
			height: ITEM_TILE,
			flexShrink: 0,
			alignItems: 'center',
			justifyContent: 'center',
			overflow: 'hidden',
			borderRadius: round ? ITEM_TILE / 2 : 48,
			border: `4px solid ${accent}`,
			backgroundColor: colors.mantle
		},
		[
			...(mosaic
				? [drawMosaic(images)]
				: images.map((image) => picture(image, round || padded ? ITEM_TILE : ITEM_IMAGE))),
			...(mosaic ? [] : drawMarks(marks, 14))
		]
	);

	const details = box({ flexDirection: 'column', gap: 26, width: NAME_WIDTH }, [
		drawProvider(item),
		...(item.name
			? [
					box(
						{
							display: 'block',
							fontSize,
							lineHeight: 1.15,
							color: colors.text,
							wordBreak: 'break-word',
							lineClamp: 2
						},
						item.name
					)
				]
			: []),
		drawFacts(item.facts),
		...(strip.length
			? [
					box(
						{ gap: 16 },
						strip.map((image) => picture(image, 80))
					)
				]
			: [])
	]);

	return drawPage(
		[
			box({ alignItems: 'center', gap: 64, marginBottom: 40 }, [tile, details]),
			// They would cover an emote of the set
			...(mosaic ? drawMarks(marks, 28) : []),
			brand()
		],
		{
			backgroundImage: `radial-gradient(circle at 270px 290px, ${accent}40, ${accent}00 640px)`
		}
	);
}

export interface PaintCardContent extends PaintedName, Labels {
	/** Name of the paint, when the painted text is another one */
	title: string | null;
}

export const drawPaintCard = (paint: PaintCardContent): Promise<string> =>
	drawPage([
		box({ flexDirection: 'column', alignItems: 'center', gap: 30, marginBottom: 48 }, [
			box({ alignItems: 'center', gap: 18 }, [
				drawProvider(paint),
				...(paint.title ? [box({ fontSize: 34, color: colors.text }, paint.title)] : [])
			]),
			drawName(paint),
			drawFacts(paint.facts)
		]),
		...drawMarks(paint.marks, 28),
		brand()
	]);

/** Size of the chat line, half a card so it stays small below the text */
export const CHAT = { width: 800, height: 160 };
const CHAT_ROW = 88;
const CHAT_SPACE = 400;
const MAX_COPIES = 3;

/** Width of a PNG when it is as tall as a row */
function rowWidth(png: string, height: number): number {
	const header = Buffer.from(png.slice(png.indexOf(',') + 1, png.indexOf(',') + 45), 'base64');
	return Math.round((header.readUInt32BE(16) / header.readUInt32BE(20)) * height);
}

const drawRow = (children: unknown[]): Promise<string> =>
	satori(
		box(
			{
				...CHAT,
				alignItems: 'center',
				gap: 18,
				padding: '0 36px',
				backgroundColor: colors.mantle,
				...text,
				fontSize: 40,
				color: colors.text
			},
			children
		),
		{ ...CHAT, fonts }
	);

interface ChatContent {
	image: string;
	/** Before the name, emotes go in the message */
	badge: boolean;
	accent: string;
}

export function drawChat({ image, badge, accent }: ChatContent): Promise<string> {
	const author = box({ color: accent, whiteSpace: 'nowrap', flexShrink: 0 }, [
		SITE_NAME,
		box({ color: colors.text }, ':')
	]);
	if (badge) {
		return drawRow([picture(image, 72), author, ':)']);
	}

	const width = Math.min(CHAT_SPACE, rowWidth(image, CHAT_ROW));
	const copies = Math.min(MAX_COPIES, Math.max(1, Math.floor(CHAT_SPACE / (width + 18))));
	return drawRow([
		picture(logo, 48),
		author,
		...Array.from({ length: copies }, () => picture(image, CHAT_ROW, width))
	]);
}

export const drawChannelChat = (images: string[]): Promise<string> =>
	drawRow([
		box(
			{ gap: 28 },
			images.map((image) => picture(image, CHAT_ROW))
		)
	]);

export const SEARCH_TILE = 136;

interface SearchContent {
	tiles: Tile[];
	logos: string[];
	round: boolean;
}

export const drawSearchCard = ({ tiles, logos, round }: SearchContent): Promise<string> =>
	drawPage(
		box({ flexDirection: 'column', alignItems: 'center', gap: 56 }, [
			box({ alignItems: 'center', gap: 32, fontSize: 88, color: colors.text }, [
				picture(logo, 132),
				SITE_NAME
			]),
			...(tiles.length
				? [
						box(
							{ gap: 22 },
							tiles.map((tile) =>
								drawTile(tile, SEARCH_TILE, round ? SEARCH_TILE / 2 : 0)
							)
						)
					]
				: []),
			box(
				{ gap: 44 },
				logos.map((image) => picture(image, LOGO))
			)
		])
	);
