<script lang="ts">
	import { appear } from '#lib/tools/motion.ts';
	import { _ } from 'svelte-i18n';

	let {
		search = '',
		onclear = undefined
	}: {
		search?: string;
		onclear?: () => void;
	} = $props();
</script>

<div
	in:appear
	role="status"
	class="alert alert-info flex max-w-7xl flex-col justify-center rounded-xl p-6 text-center shadow-xs sm:flex-row"
>
	<img
		src="/assets/dank.svg"
		alt=""
		width="280"
		height="280"
		draggable="false"
		class="h-30 w-auto shrink-0 object-contain sm:h-70"
	/>
	<div class="space-y-3">
		<h2 class="text-3xl font-semibold sm:text-5xl">{$_('common.no_results')}</h2>
		{#if search?.length}
			<p class="text-base wrap-break-word sm:text-2xl">"{search}"</p>
		{/if}
		{#if search?.length && onclear}
			<button type="button" class="btn btn-sm btn-surface" onclick={onclear}>
				{$_('search.clear')}
			</button>
		{/if}
	</div>
</div>
