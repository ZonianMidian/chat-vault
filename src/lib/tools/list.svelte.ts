import type { Preferences } from './preferences.svelte';

import {
	type FilterDimension,
	availableDimensions,
	serializeFilters,
	activeFilters,
	applyFilters,
	chooseFilter,
	parseFilters,
	type Filter
} from '#lib/utils/filters.ts';
import {
	availableSortModes,
	type SortFields,
	parseSortMode,
	effectiveSort,
	type SortMode,
	sortItems
} from '#lib/utils/sort.ts';
import { replaceState } from '$app/navigation';
import { currentUrl } from './address';
import { page } from '$app/state';

export interface ListOptions {
	sortModes: SortMode[];
	sort: SortMode;
	dimensions: FilterDimension[];
	/** Only filters within `dimensions` */
	filters: Filter[];
}

/**
 * Only the chosen order is saved. With `shared`, the URL holds the order and filters so the view
 * can be shared, and the order of a link wins over the saved one without replacing it
 */
export class ListView {
	#preferences: Preferences;
	#shared: boolean;
	#filters = $state.raw<readonly Filter[]>([]);

	constructor(
		preferences: Preferences,
		{ shared = false, filters = [] }: { shared?: boolean; filters?: readonly Filter[] } = {}
	) {
		this.#preferences = preferences;
		this.#shared = shared;
		this.#filters = filters;
	}

	get sort(): SortMode {
		const linked = this.#shared ? currentUrl().searchParams.get('sort') : null;
		return linked === null ? this.#preferences.sort : parseSortMode(linked);
	}

	get filters(): readonly Filter[] {
		return this.#shared ? parseFilters(currentUrl().searchParams.get('show')) : this.#filters;
	}

	chooseSort(mode: SortMode): void {
		this.#preferences.chooseSort(mode);
		if (this.#shared) this.#write(mode, this.filters);
	}

	choose(dimension: FilterDimension, filter: Filter | null): void {
		this.filter(chooseFilter(this.filters, dimension, filter));
	}

	filter(filters: readonly Filter[]): void {
		if (this.#shared) this.#write(this.sort, filters);
		else this.#filters = filters;
	}

	clear(): void {
		this.filter([]);
	}

	options<Item extends object>(items: readonly Item[], fields: SortFields<Item>): ListOptions {
		const sortModes = availableSortModes(items, fields);
		const dimensions = availableDimensions(items);

		return {
			sortModes,
			sort: effectiveSort(this.sort, sortModes),
			dimensions,
			filters: activeFilters(this.filters, dimensions)
		};
	}

	#write(sort: SortMode, filters: readonly Filter[]): void {
		// eslint-disable-next-line svelte/prefer-svelte-reactivity
		const url = new URL(location.href);
		const show = serializeFilters(filters);

		if (sort === 'default') url.searchParams.delete('sort');
		else url.searchParams.set('sort', sort);
		if (show) url.searchParams.set('show', show);
		else url.searchParams.delete('show');

		if (url.href === location.href) return;

		// eslint-disable-next-line svelte/no-navigation-without-resolve
		replaceState(url, page.state);
	}
}

export function arrange<Item extends object>(
	items: readonly Item[],
	{ sort, filters }: Pick<ListOptions, 'sort' | 'filters'>,
	fields: SortFields<Item>,
	locale?: string | null
): Item[] {
	return sortItems(applyFilters(items, filters), sort, fields, locale);
}
