import { checkOpacity } from '#lib/tools/opaque-images.ts';

export interface PaintMotion {
	/** ms per loop, repeated forever */
	duration: number;
	easing: string;
	/** `background-position` at each offset, from 0 to 1 */
	frames: { offset: number; position: string }[];
}

/** CSS for a name painted with a provider's paint, built on the server from its design */
export interface PaintStyle {
	/** `background-image` value, one entry per layer. Empty for paints made only of filters */
	image: string;
	filter: string | null;
	opacity: number | null;
	/** Tiles horizontally at the text's height */
	repeat?: 'x';
	/** CSS lists with one value per layer of `image` */
	layout?: { position: string; size: string; repeat: string };
	motion?: PaintMotion;
	/** Color of a line drawn around the letters by an SVG filter */
	outline?: string;
}

export const outlineId = (color: string): string => `paint-outline-${color.replace(/\W/g, '')}`;

export const hasPaintImages = ({ image }: PaintStyle): boolean => image.includes('url(');

/** FNV-1a, so equal motions share one `@keyframes` */
function hash(value: string): string {
	let result = 0x811c9dc5;
	for (let i = 0; i < value.length; i++) {
		result = Math.imul(result ^ value.charCodeAt(i), 0x01000193);
	}
	return (result >>> 0).toString(36);
}

const motionName = ({ frames }: PaintMotion): string =>
	`paint-motion-${hash(JSON.stringify(frames))}`;

const isSafeCss = (value: string): boolean => /^[\w\s%.,()+-]*$/.test(value);

/** `@keyframes` rules for the motions of `styles`. Values are checked, they end up in `<style>` */
export function motionKeyframes(styles: PaintStyle[]): string {
	const rules = new Map<string, string>();
	for (const { motion } of styles) {
		if (!motion?.frames.every(({ position }) => isSafeCss(position))) continue;
		const frames = motion.frames
			.filter(({ offset }) => Number.isFinite(offset))
			.map(
				({ offset, position }) =>
					`${+(offset * 100).toFixed(3)}%{background-position:${position}}`
			);
		rules.set(motionName(motion), frames.join(''));
	}
	return [...rules].map(([name, frames]) => `@keyframes ${name}{${frames}}`).join('');
}

/** The name color, or none once Firefox knows that the paint's only image hides it */
function baseColor({ image, layout }: PaintStyle, color: string): string {
	const url = image.match(/^url\("([^"]+)"\)$/)?.[1];
	const fills = !layout || layout.repeat === 'repeat' || layout.size === 'cover';
	if (!url || !fills) return color;

	const variable = `--opaque-${hash(url)}`;
	checkOpacity(url, variable);
	return `var(${variable}, ${color})`;
}

/** Inline style for `.paint-text`. `color` is the name color some paints blend with */
export function paintCss(style: PaintStyle, color = 'var(--color-base-content)'): string {
	const { image, filter, opacity, repeat, layout, motion, outline } = style;
	const rules = [`--user-color: ${color}`, `background-color: ${baseColor(style, color)}`];
	const filters = [outline && `url(#${outlineId(outline)})`, filter].filter(Boolean);

	if (image) rules.push(`background-image: ${image}`);
	if (filters.length) rules.push(`filter: ${filters.join(' ')}`);
	if (opacity !== null) rules.push(`opacity: ${opacity}`);
	if (layout) {
		rules.push(`background-position: ${layout.position}`, `background-size: ${layout.size}`);
		rules.push(`background-repeat: ${layout.repeat}`);
	}
	if (repeat === 'x') {
		rules.push('background-size: auto 100%', 'background-position: 0 0');
		rules.push('background-repeat: repeat-x');
	}
	// The paint's own look, not page motion: it beats the `!important` of the animations setting
	if (motion && isSafeCss(motion.easing)) {
		rules.push(
			`animation: ${motionName(motion)} ${motion.duration}ms ${motion.easing} infinite !important`
		);
	}

	return rules.join('; ');
}

export const DEFAULT_PAINT_TEXT = 'UserName';
export const MAX_PAINT_TEXT = 25;

export const cleanPaintText = (value: string | null | undefined): string =>
	(value ?? '').replace(/\W/g, '').slice(0, MAX_PAINT_TEXT);
