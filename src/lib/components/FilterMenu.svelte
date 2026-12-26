<script lang="ts">
	import {
		type FilterDimension,
		filterDimensions,
		defaultLabels,
		filterLabels,
		dimensionOf,
		type Filter
	} from '#lib/utils/filters.ts';
	import { ChevronDown, Funnel } from '@lucide/svelte';
	import { popover } from '#lib/tools/motion.ts';
	import { _ } from 'svelte-i18n';

	let {
		dimensions,
		filters,
		onchoose,
		onclear,
		inline = false
	}: {
		dimensions: readonly FilterDimension[];
		filters: readonly Filter[];
		onchoose: (dimension: FilterDimension, filter: Filter | null) => void;
		onclear: () => void;
		inline?: boolean;
	} = $props();

	const panelId = $props.id();

	let open = $state(false);
	let containerEl = $state<HTMLElement>();
	let triggerEl = $state<HTMLElement>();

	const current = (dimension: FilterDimension): Filter | null =>
		filters.find((filter) => dimensionOf(filter) === dimension) ?? null;

	function close() {
		open = false;
		triggerEl?.focus();
	}

	function handlePointerDown(event: PointerEvent) {
		if (open && containerEl && !containerEl.contains(event.target as Node)) open = false;
	}

	function handleWindowKeydown(event: KeyboardEvent) {
		if (event.key === 'Escape' && open) close();
	}
</script>

<svelte:window onpointerdown={handlePointerDown} onkeydown={handleWindowKeydown} />

{#snippet option(dimension: FilterDimension, value: Filter | null, label: string)}
	{const active = $derived(current(dimension) === value)}
	<button
		type="button"
		role="radio"
		aria-checked={active}
		class="join-item press btn btn-sm min-h-9 flex-1 px-2 font-normal sm:min-h-8 {active
			? 'btn-primary'
			: 'btn-surface'}"
		onclick={() => onchoose(dimension, value)}
	>
		<span class="truncate">{label}</span>
	</button>
{/snippet}

{#snippet list()}
	<p class="text-muted mb-2 text-sm font-semibold">{$_('filters.label')}</p>

	<div class="grid gap-2">
		{#each dimensions as dimension (dimension)}
			{const [on, off] = $derived(filterDimensions[dimension])}
			<div
				role="radiogroup"
				aria-label={[defaultLabels[dimension], filterLabels[on], filterLabels[off]]
					.flatMap((label) => (label ? $_(label) : []))
					.join(' / ')}
				class="join w-full"
			>
				{@render option(dimension, null, $_(defaultLabels[dimension] ?? 'filters.all'))}
				{@render option(dimension, on, $_(filterLabels[on]))}
				{@render option(dimension, off, $_(filterLabels[off]))}
			</div>
		{/each}
	</div>

	<button
		type="button"
		class="btn press btn-sm btn-surface mt-3 w-full font-medium"
		disabled={filters.length === 0}
		onclick={onclear}
	>
		{$_('filters.reset')}
	</button>
{/snippet}

{#if inline}
	<div>{@render list()}</div>
{:else}
	<div bind:this={containerEl} class="relative">
		<button
			bind:this={triggerEl}
			type="button"
			class="btn press border-base-content/10 min-h-11 gap-2 font-normal sm:min-h-10 {filters.length
				? 'btn-info'
				: 'btn-surface'}"
			aria-haspopup="dialog"
			aria-controls={panelId}
			aria-expanded={open}
			onclick={() => (open = !open)}
		>
			<Funnel
				class="h-4 w-4 {filters.length ? 'opacity-90' : 'opacity-75'}"
				aria-hidden="true"
			/>
			<span>{$_('filters.label')}</span>
			{#if filters.length}
				<span class="badge badge-xs bg-info-content/20 border-0 text-inherit tabular-nums">
					{filters.length}
				</span>
			{/if}
			<ChevronDown
				class="still:transition-none h-3.5 w-3.5 opacity-60 transition-transform duration-200 {open
					? 'rotate-180'
					: ''}"
				aria-hidden="true"
			/>
		</button>

		{#if open}
			<div
				id={panelId}
				transition:popover
				role="dialog"
				aria-label={$_('filters.label')}
				class="bg-base-200 rounded-box border-base-content/10 shadow-popover absolute right-0 z-30 mt-1 w-80 max-w-[calc(100vw-2rem)] border p-3"
			>
				{@render list()}
			</div>
		{/if}
	</div>
{/if}
