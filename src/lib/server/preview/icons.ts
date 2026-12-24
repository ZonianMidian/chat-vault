import type { FactKind, Fact } from '#lib/facts.ts';

import {
	Clapperboard,
	Calendar,
	Layers2,
	Palette,
	EyeOff,
	Trash,
	Globe,
	Image,
	Users,
	Star,
	User,
	Gem
} from '@lucide/svelte';
import { render } from 'svelte/server';

/** The fonts of the cards have no emoji */
const icons: Partial<Record<FactKind, typeof Globe>> = {
	global: Globe,
	animated: Clapperboard,
	still: Image,
	emotes: Image,
	zero_width: Layers2,
	unapproved: EyeOff,
	owner: User,
	artist: Palette,
	created: Calendar,
	removed: Trash,
	users: Users,
	tier: Star,
	bits: Gem
};

/** Facts that go on the image like in the pages, with their colors there */
const markColors: Partial<Record<FactKind, string>> = {
	global: '#89b4fa',
	zero_width: '#f5c2e7',
	unapproved: '#f38ba8'
};

export function factIcon(kind: FactKind, color: string): string | null {
	const icon = icons[kind];
	if (!icon) return null;

	// Filled parts use `currentColor`, which is black in an image without this style
	const svg = render(icon, { props: { color, style: `color: ${color}` } }).body;
	return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
}

export const isMark = ({ kind }: Fact): boolean => kind in markColors;

export const markIcons = (facts: Fact[]): string[] =>
	facts.flatMap(({ kind }) => {
		const color = markColors[kind];
		return (color && factIcon(kind, color)) || [];
	});
