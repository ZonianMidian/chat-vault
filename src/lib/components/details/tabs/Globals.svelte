<script lang="ts">
	import type { Badges, Paints } from '#lib/types/common.ts';

	import PaintGrid from '#lib/components/paint/PaintGrid.svelte';
	import TabContent from '#lib/components/TabContent.svelte';
	import ImageGrid from '#lib/components/ImageGrid.svelte';

	let {
		items,
		type,
		isActive
	}: {
		items: Badges[] | Paints[];
		type: 'badge' | 'paint';
		isActive: boolean;
	} = $props();
</script>

<TabContent {isActive}>
	<div class={{ 'animate-tab-in': isActive }}>
		{#if type === 'paint'}
			<PaintGrid items={items as Paints[]} />
		{:else}
			<ImageGrid
				items={items as Badges[]}
				linkPrefix="badge"
				nameKey="title"
				versionKey="version"
			/>
		{/if}
	</div>
</TabContent>
