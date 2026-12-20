/** CSS for a name painted with a provider's paint, built on the server from its design */
export interface PaintStyle {
	/** `background-image` value, one entry per layer. Empty for paints made only of filters */
	image: string;
	filter: string | null;
	opacity: number | null;
	/** Square tile size in px, repeated and scrolled */
	tile?: number;
	/** Tiles horizontally at the text's height */
	repeat?: 'x';
	animation?: 'scroll' | 'shine';
	/** Color of a line drawn around the letters by an SVG filter */
	outline?: string;
}

export const outlineId = (color: string): string => `paint-outline-${color.replace(/\W/g, '')}`;

export const hasPaintImages = ({ image }: PaintStyle): boolean => image.includes('url(');

/** Inline style for `.paint-text`. `color` is the name color some paints blend with */
export function paintCss(style: PaintStyle, color = 'var(--color-base-content)'): string {
	const { image, filter, opacity, tile, repeat, animation, outline } = style;
	const rules = [`--user-color: ${color}`, `background-color: ${color}`];
	const filters = [outline && `url(#${outlineId(outline)})`, filter].filter(Boolean);

	if (image) rules.push(`background-image: ${image}`);
	if (filters.length) rules.push(`filter: ${filters.join(' ')}`);
	if (opacity !== null) rules.push(`opacity: ${opacity}`);
	if (tile) {
		rules.push(
			`--paint-tile: ${tile}px`,
			'background-size: var(--paint-tile) var(--paint-tile)'
		);
		rules.push('background-position: 0 0', 'background-repeat: repeat');
	}
	if (repeat === 'x') {
		rules.push('background-size: auto 100%', 'background-position: 0 0');
		rules.push('background-repeat: repeat-x');
	}
	if (animation === 'scroll') rules.push('animation: paint-scroll 16s linear infinite');
	if (animation === 'shine') {
		rules.push('background-size: 200% 100%', 'animation: paint-shine 8s linear infinite');
	}

	return rules.join('; ');
}

export const DEFAULT_PAINT_TEXT = 'UserName';
export const MAX_PAINT_TEXT = 25;

export const cleanPaintText = (value: string | null | undefined): string =>
	(value ?? '').replace(/\W/g, '').slice(0, MAX_PAINT_TEXT);
