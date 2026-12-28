<script lang="ts">
	import type { Snippet } from 'svelte';

	import { expand } from '#lib/tools/motion.ts';
	import { ChevronDown } from '@lucide/svelte';

	let {
		title = '',
		logo = undefined,
		counter = undefined,
		open = true,
		isLoading = false,
		onToggle = () => {},
		children
	}: {
		title?: string;
		logo?: string;
		counter?: string;
		open?: boolean;
		isLoading?: boolean;
		onToggle?: () => void;
		children: Snippet;
	} = $props();

	let section = $state<HTMLElement>();
	let header = $state<HTMLElement>();
	let brokenLogo = $state<string | null>(null);
	const id = $props.id();
	const headingId = `${id}-heading`;
	const panelId = `${id}-panel`;

	/** Closing a section halfway through leaves its header where it was, not further down the page */
	function keepInPlace() {
		if (!section || !header) return;
		const hidden = header.getBoundingClientRect().top - section.getBoundingClientRect().top;
		if (hidden > 0) scrollBy({ top: -hidden, behavior: 'instant' });
	}
</script>

<section
	bind:this={section}
	aria-labelledby={headingId}
	class="bg-base-100 overflow-clip rounded-xl"
>
	<h2 bind:this={header} id={headingId} class="bg-base-100 sticky top-16 z-10 m-0">
		<button
			type="button"
			class="hover:bg-base-content/5 focus-visible:outline-accent flex w-full cursor-pointer items-center gap-2 rounded-xl p-3 text-left transition-colors select-none focus-visible:outline-2 focus-visible:-outline-offset-2 sm:gap-3 sm:p-4"
			aria-expanded={open}
			aria-controls={open ? panelId : undefined}
			disabled={isLoading}
			onclick={onToggle}
		>
			{#if isLoading}
				<span class="skeleton h-6 w-32 rounded"></span>
			{:else}
				{#if logo && brokenLogo !== logo}
					<img
						src={logo}
						alt=""
						width="28"
						height="28"
						loading="lazy"
						decoding="async"
						draggable="false"
						class="h-7 w-7 shrink-0 object-contain"
						onerror={() => (brokenLogo = logo)}
					/>
				{/if}
				{#if title}
					<span class="min-w-0 flex-1 truncate text-lg font-semibold sm:text-xl">
						{title}
					</span>
				{/if}
				{#if counter}
					<span class="text-ink-secondary shrink-0 text-sm font-medium tabular-nums">
						{counter}
					</span>
				{/if}
				<ChevronDown
					class="still:transition-none h-4 w-4 shrink-0 opacity-70 transition-transform duration-200 {open
						? 'rotate-180'
						: ''}"
					aria-hidden="true"
				/>
			{/if}
		</button>
		{#if open}
			<span class="border-base-content/10 mx-3 block border-t sm:mx-4"></span>
		{/if}
	</h2>

	{#if open}
		<div
			id={panelId}
			transition:expand
			onoutroend={keepInPlace}
			class="isolate p-3 sm:p-4 [&_:focus-visible]:scroll-mt-20"
		>
			{@render children()}
		</div>
	{/if}
</section>
