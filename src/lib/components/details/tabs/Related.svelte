<script lang="ts">
	import type { Variant, Badges, Emotes } from '#lib/types/common.ts';

	import { availableDimensions, applyFilters, type Filter } from '#lib/utils/filters.ts';

	import FilterMenu from '#lib/components/FilterMenu.svelte';
	import TabContent from '#lib/components/TabContent.svelte';
	import Pagination from '#lib/components/Pagination.svelte';
	import ImageGrid from '#lib/components/ImageGrid.svelte';

	let {
		items,
		type,
		isActive,
		logo = true
	}: {
		items: (Emotes | Badges | Variant)[];
		type: 'emote' | 'badge';
		isActive: boolean;
		logo?: boolean;
	} = $props();

	const itemsPerPage = 18;

	let selected = $state<Filter | null>(null);

	const motion = $derived(availableDimensions(items).includes('motion'));
	const filters = $derived(motion && selected ? [selected] : []);
	const visible = $derived(applyFilters(items, filters));
	let currentPage = $state(1);

	const maxPage = $derived(Math.ceil(visible.length / itemsPerPage));
	const pageItems = $derived(
		visible.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage)
	);
</script>

<TabContent {isActive}>
	{#if motion}
		<div class="flex justify-end">
			<FilterMenu
				dimensions={['motion']}
				{filters}
				onchoose={(_, filter) => {
					selected = filter;
					currentPage = 1;
				}}
				onclear={() => {
					selected = null;
					currentPage = 1;
				}}
			/>
		</div>
	{/if}
	<Pagination
		{currentPage}
		{maxPage}
		onPrevPage={() => (currentPage = Math.max(1, currentPage - 1))}
		onNextPage={() => (currentPage = Math.min(maxPage, currentPage + 1))}
	/>

	<div class={{ 'animate-tab-in': isActive }}>
		<ImageGrid
			{logo}
			linkPrefix={type}
			items={pageItems}
			nameKey={type === 'emote' ? 'name' : 'title'}
			versionKey={type === 'badge' ? 'version' : null}
		/>
	</div>
</TabContent>
