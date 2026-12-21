<script lang="ts">
	import type { ListOptions, ListView } from '#lib/tools/list.svelte.ts';

	import { X } from '@lucide/svelte';
	import { _ } from 'svelte-i18n';

	import FilterMenu from '#lib/components/FilterMenu.svelte';
	import SortPicker from '#lib/components/SortPicker.svelte';

	let { view, options }: { view: ListView; options: ListOptions } = $props();

	const titleId = $props.id();

	let dialog: HTMLDialogElement | undefined;

	export function open() {
		dialog?.showModal();
	}

	function close() {
		dialog?.close();
	}
</script>

<dialog bind:this={dialog} class="modal modal-bottom sm:modal-middle" aria-labelledby={titleId}>
	<div class="modal-box bg-base-200 max-h-[85vh] space-y-5 overflow-y-auto p-4">
		<div class="flex items-center justify-between">
			<h2 id={titleId} class="text-xl font-semibold">{$_('filters.options')}</h2>
			<button
				type="button"
				class="btn btn-ghost btn-sm btn-circle min-h-11 min-w-11"
				aria-label={$_('common.close')}
				onclick={close}
			>
				<X class="h-4 w-4" aria-hidden="true" />
			</button>
		</div>

		{#if options.sortModes.length > 1}
			<SortPicker
				inline
				modes={options.sortModes}
				value={options.sort}
				onselect={(mode) => view.chooseSort(mode)}
			/>
		{/if}

		{#if options.dimensions.length}
			{#if options.sortModes.length > 1}<div class="divider my-0"></div>{/if}

			<FilterMenu
				inline
				dimensions={options.dimensions}
				filters={options.filters}
				onchoose={(dimension, filter) => view.choose(dimension, filter)}
				onclear={() => view.clear()}
			/>
		{/if}
	</div>
	<form method="dialog" class="modal-backdrop">
		<button type="submit">{$_('common.close')}</button>
	</form>
</dialog>
