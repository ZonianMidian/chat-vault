import { serializeFilters, parseFilters, type Filter } from '#lib/utils/filters.ts';
import { parseSortMode, type SortMode } from '#lib/utils/sort.ts';
import { readableColor } from '#lib/utils/readable.ts';
import { deleteCookie, writeCookie } from './cookies';
import { getContext, setContext } from 'svelte';
import { setMotion } from './motion';

export interface SavedPreferences {
	motion: boolean | null;
	counts: boolean;
	logos: boolean;
	blur: boolean;
	readableColors: boolean;
	sort: SortMode;
	filters: Filter[];
}

const KEY = Symbol('preferences');

type PreferenceCookie =
	'motion' | 'counts' | 'logos' | 'blur' | 'readable-colors' | 'sort' | 'show';

export function readPreferences(
	read: (name: string) => string | null | undefined
): SavedPreferences {
	const motion = read('motion');

	return {
		motion: motion === '1' ? true : motion === '0' ? false : null,
		counts: read('counts') === '1',
		logos: read('logos') !== '0',
		blur: read('blur') !== '0',
		readableColors: read('readable-colors') !== '0',
		sort: parseSortMode(read('sort')),
		filters: parseFilters(read('show'))
	};
}

function save(name: PreferenceCookie, value: string): void {
	if (typeof document === 'undefined') return;
	if (value) writeCookie(name, value);
	else deleteCookie(name);
}

export class Preferences {
	motion = $state<boolean | null>(null);
	counts = $state(false);
	logos = $state(true);
	blur = $state(true);
	/** On by default, as on Twitch */
	readableColors = $state(true);
	sort = $state<SortMode>('default');
	filters = $state.raw<readonly Filter[]>([]);

	constructor({ motion, counts, logos, blur, readableColors, sort, filters }: SavedPreferences) {
		this.motion = motion;
		this.counts = counts;
		this.logos = logos;
		this.blur = blur;
		this.readableColors = readableColors;
		this.sort = sort;
		this.filters = filters;
	}

	chooseMotion(motion: boolean | null): void {
		this.motion = motion;
		save('motion', motion === null ? '' : motion ? '1' : '0');
		setMotion(motion);
	}

	toggleCounts(): void {
		this.counts = !this.counts;
		save('counts', this.counts ? '1' : '');
	}

	toggleLogos(): void {
		this.logos = !this.logos;
		save('logos', this.logos ? '' : '0');
	}

	toggleBlur(): void {
		this.blur = !this.blur;
		save('blur', this.blur ? '' : '0');
	}

	toggleReadableColors(): void {
		this.readableColors = !this.readableColors;
		save('readable-colors', this.readableColors ? '' : '0');
	}

	/** Without a `theme` it follows the `color-scheme` of the page */
	nameColor(color: string, theme?: 'dark' | 'light'): string {
		if (!this.readableColors) return color;
		return theme
			? readableColor(color, theme)
			: `light-dark(${readableColor(color, 'light')}, ${readableColor(color, 'dark')})`;
	}

	chooseSort(mode: SortMode): void {
		this.sort = mode;
		save('sort', mode === 'default' ? '' : mode);
	}

	filter(filters: readonly Filter[]): void {
		const serialized = serializeFilters(filters);
		this.filters = parseFilters(serialized);
		save('show', serialized);
	}
}

const defaults = (): Preferences => new Preferences(readPreferences(() => undefined));

export const createPreferences = (saved: SavedPreferences): Preferences =>
	setContext(KEY, new Preferences(saved));

export const getPreferences = (): Preferences => getContext<Preferences>(KEY) ?? defaults();
