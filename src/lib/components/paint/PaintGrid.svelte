<script lang="ts">
	import type { TooltipContent, TooltipPart } from '#lib/tools/tooltip.svelte.ts';
	import type { Paints } from '#lib/types/common.ts';

	import { getPreferences } from '#lib/tools/preferences.svelte.ts';
	import { providerName } from '#lib/providers/index.ts';
	import { tooltip } from '#lib/tools/tooltip.svelte.ts';
	import { recall, keep } from '#lib/tools/comeback.ts';
	import { appear, glide } from '#lib/tools/motion.ts';
	import { DEFAULT_COLOR } from '#lib/utils/color.ts';
	import { paintCss } from '#lib/utils/paints.ts';
	import { date, _ } from 'svelte-i18n';
	import { resolve } from '$app/paths';

	import PaintFilters from '#lib/components/paint/PaintFilters.svelte';
	import UsageCount from '#lib/components/UsageCount.svelte';
	import ShowMore from '#lib/components/ShowMore.svelte';
	import Marquee from '#lib/components/Marquee.svelte';

	const BATCH = 60;

	let {
		items = [],
		isLoading = false,
		placeholderCount = 20
	}: {
		items?: Paints[];
		isLoading?: boolean;
		placeholderCount?: number;
	} = $props();

	const preferences = getPreferences();
	const nameColor = $derived(preferences.nameColor(DEFAULT_COLOR));

	const list = $derived(`paint:${items[0]?.provider}:${items.length}`);
	let limit = $derived(recall<number>(list) ?? BATCH);
	keep(() => (limit > BATCH ? { [list]: limit } : {}));

	const shown = $derived(items.slice(0, limit));

	let grid = $state<HTMLElement>();
	$effect.pre(() => {
		void shown;
		if (grid) glide(grid);
	});

	function getTooltip(paint: Paints): TooltipContent {
		const noteParts: TooltipPart[] = [];
		const created = paint.createdAt ? new Date(paint.createdAt) : null;
		if (created && !Number.isNaN(created.getTime())) {
			noteParts.push({
				text: `${$_('common.info.created')} ${$date(created, { format: 'medium' })}`
			});
		}

		return {
			title: paint.title,
			subtitleParts: paint.creator?.username
				? [{ text: paint.creator.username, tone: 'info' }]
				: undefined,
			description: paint.description || undefined,
			counts: paint.uses != null ? [{ kind: 'users', count: paint.uses }] : [],
			noteParts: noteParts.length ? noteParts : undefined,
			provider: providerName(paint.provider)
		};
	}
</script>

<PaintFilters styles={shown.map((paint) => paint.style)} />

<div bind:this={grid} class="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
	{#if isLoading}
		{#each Array.from({ length: placeholderCount }, (_, i) => i) as index (index)}
			<div class="bg-base-200 flex flex-col items-center rounded-lg px-3 py-6">
				<div class="skeleton h-6 w-28"></div>
				<div class="skeleton mt-2 h-4 w-12"></div>
			</div>
		{/each}
	{:else}
		{#each shown as paint, index (`${paint.provider}:${paint.id}`)}
			<div class="grid-tile stagger min-w-0" style:--i={index % BATCH}>
				<a
					href={resolve('/paint/[provider]/[id]', {
						provider: paint.provider,
						id: paint.id
					})}
					{@attach tooltip(() => getTooltip(paint))}
					class="press bg-base-300 hover:bg-base-content/10 flex h-full w-full min-w-0 flex-col items-center justify-center rounded-lg px-3 py-6"
				>
					<Marquee
						text={paint.title}
						class="paint-text text-center text-lg font-extrabold"
						style={paintCss(paint.style, nameColor)}
					/>

					{#if preferences.counts && paint.uses != null}
						<span in:appear class="mt-1">
							<UsageCount count={paint.uses} kind="users" compact />
						</span>
					{/if}
				</a>
			</div>
		{/each}
	{/if}
</div>

{#if !isLoading}
	<ShowMore remaining={Math.max(0, items.length - limit)} onmore={() => (limit += BATCH)} />
{/if}
