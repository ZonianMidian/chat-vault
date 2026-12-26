interface Flaggable {
	zero_width?: boolean;
	approved?: boolean;
	animated?: boolean;
	deleted?: boolean;
}

/**
 * Opposite filters per dimension are mutually exclusive, dimensions combine with AND. Without a
 * status, removed items stay hidden
 */
export const filterDimensions = {
	status: ['removed', 'any'],
	'zero-width': ['zero-width', 'regular'],
	approval: ['unapproved', 'approved'],
	motion: ['animated', 'static']
} as const;

export type FilterDimension = keyof typeof filterDimensions;
export type Filter = (typeof filterDimensions)[FilterDimension][number];

const dimensions = Object.keys(filterDimensions) as FilterDimension[];
const allFilters = dimensions.flatMap((dimension) => filterDimensions[dimension]) as Filter[];

const matchers: Record<Filter, (item: Flaggable) => boolean> = {
	removed: (item) => item.deleted === true,
	any: () => true,
	'zero-width': (item) => item.zero_width === true,
	regular: (item) => item.zero_width !== true,
	unapproved: (item) => item.approved === false,
	approved: (item) => item.approved !== false,
	animated: (item) => item.animated === true,
	static: (item) => item.animated === false
};

const SEPARATOR = '.';

export const dimensionOf = (filter: Filter): FilterDimension =>
	dimensions.find((dimension) =>
		(filterDimensions[dimension] as readonly Filter[]).includes(filter)
	)!;

/** Known filters in canonical order, first one per dimension */
function normalize(filters: readonly string[]): Filter[] {
	const seen = new Set<FilterDimension>();

	return allFilters.filter((filter) => {
		if (!filters.includes(filter)) return false;
		const dimension = dimensionOf(filter);
		if (seen.has(dimension)) return false;
		seen.add(dimension);
		return true;
	});
}

export const parseFilters = (value: string | null | undefined): Filter[] =>
	normalize(value?.split(SEPARATOR) ?? []);

export const serializeFilters = (filters: readonly Filter[]): string =>
	normalize(filters).join(SEPARATOR);

export function chooseFilter(
	filters: readonly Filter[],
	dimension: FilterDimension,
	filter: Filter | null
): Filter[] {
	const rest = filters.filter((item) => dimensionOf(item) !== dimension);
	return normalize(filter ? [...rest, filter] : rest);
}

/** Only offered when items exist on both sides */
export function availableDimensions(items: readonly object[]): FilterDimension[] {
	return dimensions.filter((dimension) => {
		const [on, off] = filterDimensions[dimension];
		const list = items as readonly Flaggable[];
		return list.some(matchers[on]) && list.some(matchers[off]);
	});
}

/** Drops saved filters this list does not support, so other pages are not emptied */
export const activeFilters = (
	filters: readonly Filter[],
	available: readonly FilterDimension[]
): Filter[] => filters.filter((filter) => available.includes(dimensionOf(filter)));

/** The items the status filter lets through, the available ones by default */
export function withStatus<Item extends object>(
	items: readonly Item[],
	filters: readonly Filter[]
): Item[] {
	if (filters.includes('any')) return [...items];
	const removed = filters.includes('removed');
	return items.filter((item) => !!(item as Flaggable).deleted === removed);
}

export function applyFilters<Item extends object>(
	items: readonly Item[],
	filters: readonly Filter[]
): Item[] {
	const visible = withStatus(items, filters);
	if (!filters.length) return visible;
	return visible.filter((item) => filters.every((filter) => matchers[filter](item as Flaggable)));
}

/** What a dimension shows without a filter, when that is not everything */
export const defaultLabels: Partial<Record<FilterDimension, string>> = {
	status: 'filters.active'
};

export const filterLabels: Record<Filter, string> = {
	removed: 'filters.removed',
	any: 'filters.all',
	'zero-width': 'common.zero_width',
	regular: 'filters.regular',
	unapproved: 'filters.unapproved',
	approved: 'emote.info.approved',
	animated: 'filters.animated',
	static: 'filters.static'
};
