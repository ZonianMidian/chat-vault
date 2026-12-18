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
import { page } from '$app/state';

export interface ListOptions {
	sortModes: SortMode[];
	sort: SortMode;
	dimensions: FilterDimension[];
	/** Only filters within `dimensions` */
	filters: Filter[];
}

/**
 * Starts from the saved preferences unless the URL overrides them. With `params`, changes are
 * written to the URL so the view can be shared
 */
export class ListView {
	#preferences: Preferences;
	#sync: boolean;
	#sort = $state<SortMode | null>(null);
	#filters = $state.raw<readonly Filter[] | null>(null);

	constructor(
		preferences: Preferences,
		params: Pick<URLSearchParams, 'get' | 'has'> | null = null
	) {
		this.#preferences = preferences;
		this.#sync = params !== null;

		if (params?.has('sort')) this.#sort = parseSortMode(params.get('sort'));
		if (params?.has('show')) this.#filters = parseFilters(params.get('show'));
	}

	get sort(): SortMode {
		return this.#sort ?? this.#preferences.sort;
	}

	get filters(): readonly Filter[] {
		return this.#filters ?? this.#preferences.filters;
	}

	chooseSort(mode: SortMode): void {
		this.#preferences.chooseSort(mode);
		this.#sort = null;
		this.#write();
	}

	choose(dimension: FilterDimension, filter: Filter | null): void {
		this.filter(chooseFilter(this.filters, dimension, filter));
	}

	filter(filters: readonly Filter[]): void {
		this.#preferences.filter(filters);
		this.#filters = null;
		this.#write();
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

	#write(): void {
		if (!this.#sync || typeof location === 'undefined') return;

		// eslint-disable-next-line svelte/prefer-svelte-reactivity
		const url = new URL(location.href);
		const show = serializeFilters(this.filters);

		if (this.sort === 'default') url.searchParams.delete('sort');
		else url.searchParams.set('sort', this.sort);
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
