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

	let brokenLogo = $state<string | null>(null);
	const id = $props.id();
	const headingId = `${id}-heading`;
	const panelId = `${id}-panel`;
</script>

<section aria-labelledby={headingId} class="bg-base-100 rounded-xl">
	<h2 id={headingId} class="m-0">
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
	</h2>

	{#if open}
		<div id={panelId} transition:expand class="px-3 pb-3 sm:px-4 sm:pb-4">
			<div class="border-base-content/10 border-t pt-3 sm:pt-4">
				{@render children()}
			</div>
		</div>
	{/if}
</section>
