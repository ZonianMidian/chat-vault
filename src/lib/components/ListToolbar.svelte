<script lang="ts">
	import type { ListOptions, ListView } from '#lib/tools/list.svelte.ts';

	import { SlidersHorizontal, Search } from '@lucide/svelte';
	import { _ } from 'svelte-i18n';

	import MobileOptions from '#lib/components/MobileOptions.svelte';
	import FilterMenu from '#lib/components/FilterMenu.svelte';
	import SortPicker from '#lib/components/SortPicker.svelte';
	import TextField from '#lib/components/TextField.svelte';

	let {
		search = $bindable(''),
		label,
		view,
		options,
		onsearch = undefined,
		class: className = ''
	}: {
		search?: string;
		label: string;
		view: ListView;
		options: ListOptions;
		onsearch?: (value: string) => void;
		class?: string;
	} = $props();

	let dialog = $state<MobileOptions>();

	const active = $derived(Number(options.sort !== 'default') + options.filters.length);
</script>

<div class="flex w-full items-center gap-2 sm:w-auto {className}">
	<TextField
		class="bg-base-100 min-h-11 min-w-0 flex-1 sm:min-h-10 sm:w-64 sm:flex-none"
		type="search"
		icon={Search}
		{label}
		clearLabel={$_('search.clear')}
		bind:value={search}
		oninput={(event) => onsearch?.(event.currentTarget.value)}
		onclear={() => onsearch?.('')}
	/>

	<div class="hidden shrink-0 items-center gap-2 sm:flex">
		{#if options.sortModes.length > 1}
			<SortPicker
				modes={options.sortModes}
				value={options.sort}
				onselect={(mode) => view.chooseSort(mode)}
			/>
		{/if}
		{#if options.dimensions.length}
			<FilterMenu
				dimensions={options.dimensions}
				filters={options.filters}
				onchoose={(dimension, filter) => view.choose(dimension, filter)}
				onclear={() => view.clear()}
			/>
		{/if}
	</div>

	{#if options.sortModes.length > 1 || options.dimensions.length}
		<button
			type="button"
			class="btn press border-base-content/10 relative min-h-11 min-w-11 shrink-0 px-3 sm:hidden {active
				? 'btn-info'
				: 'btn-surface'}"
			aria-label={$_('filters.options')}
			aria-haspopup="dialog"
			onclick={() => dialog?.open()}
		>
			<SlidersHorizontal class="h-4 w-4" aria-hidden="true" />
			{#if active}
				<span class="badge badge-xs bg-info-content/20 border-0 text-inherit tabular-nums">
					{active}
				</span>
			{/if}
		</button>
		<MobileOptions bind:this={dialog} {view} {options} />
	{/if}
</div>
