<script lang="ts">
	import type { SortMode } from '#lib/utils/sort.ts';

	import {
		ArrowDownNarrowWide,
		ArrowDownWideNarrow,
		CalendarArrowDown,
		CalendarArrowUp,
		TrendingDown,
		ArrowDownAZ,
		ArrowDownZA,
		ArrowUpDown,
		ChevronDown,
		TrendingUp
	} from '@lucide/svelte';
	import { popover } from '#lib/tools/motion.ts';
	import { _ } from 'svelte-i18n';

	let {
		modes,
		value,
		onselect,
		inline = false
	}: {
		modes: readonly SortMode[];
		value: SortMode;
		onselect: (mode: SortMode) => void;
		inline?: boolean;
	} = $props();

	const icons: Record<SortMode, typeof ArrowUpDown> = {
		default: ArrowUpDown,
		'name-asc': ArrowDownAZ,
		'name-desc': ArrowDownZA,
		'uses-desc': ArrowDownWideNarrow,
		'uses-asc': ArrowDownNarrowWide,
		'channels-desc': TrendingUp,
		'channels-asc': TrendingDown,
		'date-desc': CalendarArrowDown,
		'date-asc': CalendarArrowUp
	};

	const panelId = $props.id();

	let open = $state(false);
	let containerEl = $state<HTMLElement>();
	let triggerEl = $state<HTMLElement>();

	const CurrentIcon = $derived(icons[value]);

	function close() {
		open = false;
		triggerEl?.focus();
	}

	function choose(mode: SortMode) {
		onselect(mode);
		if (!inline) close();
	}

	function handlePointerDown(event: PointerEvent) {
		if (open && containerEl && !containerEl.contains(event.target as Node)) open = false;
	}

	function handleWindowKeydown(event: KeyboardEvent) {
		if (event.key === 'Escape' && open) close();
	}
</script>

<svelte:window onpointerdown={handlePointerDown} onkeydown={handleWindowKeydown} />

{#snippet list()}
	<p class="text-muted mb-2 text-sm font-semibold">{$_('sort.label')}</p>

	<div role="group" aria-label={$_('sort.label')} class="grid grid-cols-2 gap-2">
		{#each modes as mode (mode)}
			{const active = $derived(value === mode)}
			{const Icon = $derived(icons[mode])}
			<button
				type="button"
				aria-pressed={active}
				class="btn btn-sm press h-auto min-h-9 justify-start gap-2 py-1 text-left leading-tight font-normal first:col-span-2 sm:min-h-8 {active
					? 'btn-primary'
					: 'btn-surface'}"
				onclick={() => choose(mode)}
			>
				<Icon class="h-4 w-4 shrink-0 opacity-75" aria-hidden="true" />
				{$_(`sort.${mode}`)}
			</button>
		{/each}
	</div>
{/snippet}

{#if inline}
	<div>{@render list()}</div>
{:else}
	<div bind:this={containerEl} class="relative">
		<button
			bind:this={triggerEl}
			type="button"
			class="btn border-base-content/10 press min-h-11 gap-2 font-normal sm:min-h-10 {value ===
			'default'
				? 'btn-surface'
				: 'btn-info'}"
			aria-label="{$_('sort.label')}: {$_(`sort.${value}`)}"
			aria-haspopup="dialog"
			aria-controls={panelId}
			aria-expanded={open}
			onclick={() => (open = !open)}
		>
			{#key value}
				<span class="animate-icon-pop inline-flex">
					<CurrentIcon class="h-4 w-4 opacity-75" aria-hidden="true" />
				</span>
			{/key}
			<span>{$_('sort.label')}</span>
			<ChevronDown
				class="h-3.5 w-3.5 opacity-60 transition-transform duration-200 {open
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
				aria-label={$_('sort.label')}
				class="bg-base-200 rounded-box border-base-content/10 shadow-popover absolute right-0 z-30 mt-1 w-72 max-w-[calc(100vw-2rem)] border p-3"
			>
				{@render list()}
			</div>
		{/if}
	</div>
{/if}
