<script lang="ts" generics="T extends Emotes | Badges | Paints">
	import type { Paints, Badges, Emotes } from '#lib/types/common.ts';
	import type { SortFields } from '#lib/utils/sort.ts';

	import { providerName, providerLogo } from '#lib/providers/index.ts';
	import { getPreferences } from '#lib/tools/preferences.svelte.ts';
	import { ListView, arrange } from '#lib/tools/list.svelte.ts';
	import { recall, keep } from '#lib/tools/comeback.ts';
	import { groupByProvider } from '#lib/utils/index.ts';
	import { withStatus } from '#lib/utils/filters.ts';
	import { appear } from '#lib/tools/motion.ts';
	import { locale, _ } from 'svelte-i18n';
	import { page } from '$app/state';

	import PaintGrid from '#lib/components/paint/PaintGrid.svelte';
	import ListToolbar from '#lib/components/ListToolbar.svelte';
	import SearchError from '#lib/components/SearchError.svelte';
	import FilterEmpty from '#lib/components/FilterEmpty.svelte';
	import Collapsible from '#lib/components/Collapsible.svelte';
	import ImageGrid from '#lib/components/ImageGrid.svelte';

	let {
		title,
		placeholder,
		items = null,
		filter,
		linkPrefix,
		nameKey = 'name',
		versionKey = null,
		placeholderGroups = 2
	}: {
		title: string;
		placeholder: string;
		items?: T[] | null;
		filter: (items: T[], search: string) => T[];
		linkPrefix: 'emote' | 'badge' | 'paint';
		nameKey?: string;
		versionKey?: string | null;
		placeholderGroups?: number;
	} = $props();

	const view = new ListView(getPreferences(), page.url.searchParams);

	let search = $state(recall<string>('search') ?? '');
	let closed = $state(recall<Record<string, boolean>>('closed') ?? {});
	keep(() => ({ search, closed: $state.snapshot(closed) }));

	const fields: SortFields<T> = {
		name: (item) => String((item as unknown as Record<string, unknown>)[nameKey] ?? ''),
		uses: (item) => item.uses,
		channels: (item) => ('channelCount' in item ? item.channelCount : undefined),
		date: (item) => item.createdAt,
		id: (item) => item.id
	};

	const searching = $derived(search.trim().length > 0);
	const options = $derived(view.options(items ?? [], fields));
	const all = $derived(withStatus(items ?? [], options.filters));

	const providers = $derived(Object.entries(groupByProvider(all)));
	const groups = $derived(
		providers
			.map(([provider, group]) => {
				const found = filter(group, search);
				return {
					provider,
					total: group.length,
					found: found.length,
					list: arrange(found, options, fields, $locale)
				};
			})
			.filter(({ found }) => found > 0)
	);

	const totalShown = $derived(groups.reduce((sum, { list }) => sum + list.length, 0));
	const totalFound = $derived(groups.reduce((sum, { found }) => sum + found, 0));

	const countOf = (count: number): string =>
		$_(`common.count.${linkPrefix}s`, { values: { count } });

	function counter(shown: number, total: number): string {
		return shown === total
			? countOf(total)
			: $_('filters.shown', { values: { shown, total: countOf(total) } });
	}
</script>

<div class="container-general">
	<div
		class="bg-neutral border-base-content/10 mx-auto w-full max-w-7xl space-y-6 rounded-xl border p-4 shadow-xs sm:p-6"
	>
		<div class="mb-6 flex w-full flex-col gap-3 sm:flex-row sm:items-center sm:gap-4">
			<div class="min-w-0 flex-1 text-center sm:text-left">
				<h1 class="text-3xl font-semibold tracking-tight sm:text-4xl">{title}</h1>
				<p class="mt-1.5 min-h-6 tabular-nums">
					{#if items}
						<span in:appear class="text-ink-secondary text-sm font-medium">
							{counter(totalShown, all.length)}
						</span>
					{:else}
						<span class="skeleton inline-block h-5 w-24 align-middle"></span>
					{/if}
				</p>
			</div>
			<ListToolbar label={placeholder} {view} {options} bind:search />
		</div>

		<p class="sr-only" role="status" aria-live="polite">
			{#if searching && items}
				{$_('search.results', { values: { count: totalShown } })}
			{/if}
		</p>

		{#if !items}
			<div class="space-y-4">
				{#each Array.from({ length: placeholderGroups }, (_, i) => i) as index (index)}
					<Collapsible isLoading={true}>
						{#if linkPrefix === 'paint'}
							<PaintGrid isLoading={true} />
						{:else}
							<ImageGrid isLoading={true} placeholderCount={36} />
						{/if}
					</Collapsible>
				{/each}
			</div>
		{:else if totalFound === 0}
			<SearchError {search} onclear={() => (search = '')} />
		{:else if totalShown === 0}
			<FilterEmpty onclear={() => view.clear()} />
		{:else}
			<div class="space-y-4">
				{#each groups as { provider, list, total } (provider)}
					{#if list.length}
						<Collapsible
							open={searching || !closed[provider]}
							logo={providerLogo(provider)}
							title={providerName(provider)}
							counter={counter(list.length, total)}
							onToggle={() => (closed[provider] = !closed[provider])}
						>
							{#if linkPrefix === 'paint'}
								<PaintGrid items={list as Paints[]} />
							{:else}
								<ImageGrid
									items={list as (Emotes | Badges)[]}
									{linkPrefix}
									{nameKey}
									{versionKey}
								/>
							{/if}
						</Collapsible>
					{/if}
				{/each}
			</div>
		{/if}
	</div>
</div>
