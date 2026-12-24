import { toHex, toHsv } from '#lib/utils/color.ts';
import sharp from 'sharp';

const SAMPLE = 48;
const HUES = 24;
/** Darker or purer colors are hard to read on the background */
const MIN_VALUE = 0.9;
const MAX_SATURATION = 0.7;
/** Blue looks darker than the rest */
const MAX_BLUE_SATURATION = 0.5;
const MIN_SATURATION = 0.15;
/** Share of the pixels that must have a color */
const MIN_COLORED = 0.02;

/** Color of the theme, for images without one of their own */
export const DEFAULT_ACCENT = '#CBA6F7';

const hexOf = (channels: number[]): string =>
	`#${channels.map((channel) => Math.round(channel).toString(16).padStart(2, '0')).join('')}`;

export function brighten(hex: string): string {
	const color = toHsv(hex);
	const isBlue = color.hue > 210 && color.hue < 280;

	return toHex({
		hue: color.hue,
		saturation: Math.min(isBlue ? MAX_BLUE_SATURATION : MAX_SATURATION, color.saturation),
		value: Math.max(MIN_VALUE, color.value)
	});
}

export const isVivid = (hex: string): boolean => toHsv(hex).saturation >= MIN_SATURATION;

/** The most vivid color written in a style */
export function vividColor(css: string): string | null {
	const strength = (hex: string) => {
		const { saturation, value } = toHsv(hex);
		return saturation * value;
	};
	const colors = css.match(/#[\da-f]{6}/gi) ?? [];
	return colors.length ? colors.reduce((a, b) => (strength(b) > strength(a) ? b : a)) : null;
}

/** The most common vivid color of an image */
export async function accentOf(image: string): Promise<string> {
	const pixels = await sharp(Buffer.from(image.slice(image.indexOf(',') + 1), 'base64'))
		.resize(SAMPLE, SAMPLE, { fit: 'inside' })
		.toColourspace('srgb')
		.ensureAlpha()
		.raw()
		.toBuffer();

	const buckets = Array.from({ length: HUES }, () => ({ weight: 0, sum: [0, 0, 0] }));
	for (let i = 0; i < pixels.length; i += 4) {
		const rgb = [pixels[i], pixels[i + 1], pixels[i + 2]];
		const { hue, saturation, value } = toHsv(hexOf(rgb));
		const weight = (pixels[i + 3] / 255) * saturation * value;
		const bucket = buckets[Math.floor((hue / 360) * HUES) % HUES];

		bucket.weight += weight;
		rgb.forEach((channel, at) => (bucket.sum[at] += channel * weight));
	}

	const { weight, sum } = buckets.reduce((best, next) =>
		next.weight > best.weight ? next : best
	);
	if (weight < (pixels.length / 4) * MIN_COLORED) return DEFAULT_ACCENT;
	return brighten(hexOf(sum.map((channel) => channel / weight)));
}
