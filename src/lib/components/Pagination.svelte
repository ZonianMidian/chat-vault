<script lang="ts">
	import { ChevronRight, ChevronLeft } from '@lucide/svelte';
	import { _ } from 'svelte-i18n';

	let {
		onPrevPage,
		onNextPage,
		currentPage,
		maxPage
	}: {
		onPrevPage: () => void;
		onNextPage: () => void;
		currentPage: number;
		maxPage: number;
	} = $props();
</script>

<nav
	aria-label={$_('common.pagination')}
	class="mx-auto mb-4 flex w-full justify-center md:absolute md:top-0 md:right-0 md:z-10 md:mx-0 md:mb-0 md:w-auto"
>
	<div class="join flex w-full md:inline-flex md:w-auto">
		<button
			type="button"
			class="group press join-item btn btn-sm w-full flex-1 md:w-auto md:flex-none"
			aria-label={$_('common.previous_page')}
			onclick={onPrevPage}
			disabled={currentPage === 1}
		>
			<ChevronLeft
				class="still:transition-none h-4 w-4 transition-transform duration-150 group-enabled:group-hover:-translate-x-0.5"
				aria-hidden="true"
			/>
		</button>
		<span
			aria-current="page"
			class="join-item btn btn-sm text-ink-secondary pointer-events-none w-full flex-1 cursor-default text-xs font-semibold tabular-nums sm:text-sm md:w-auto md:flex-none"
		>
			{currentPage}
		</span>
		<button
			type="button"
			class="group press join-item btn btn-sm w-full flex-1 md:w-auto md:flex-none"
			aria-label={$_('common.next_page')}
			onclick={onNextPage}
			disabled={currentPage >= maxPage}
		>
			<ChevronRight
				class="still:transition-none h-4 w-4 transition-transform duration-150 group-enabled:group-hover:translate-x-0.5"
				aria-hidden="true"
			/>
		</button>
	</div>
</nav>
