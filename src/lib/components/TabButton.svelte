<script lang="ts">
	import type { Component } from 'svelte';

	import { number } from 'svelte-i18n';

	let {
		id,
		isActive,
		changeTab,
		icon: Icon = null,
		label = null,
		image = null,
		count = null
	}: {
		id: string;
		isActive: boolean;
		changeTab: (id: string) => void;
		icon?: Component<{ class?: string; 'aria-hidden'?: 'true' }> | null;
		label?: string | null;
		image?: string | null;
		count?: number | null;
	} = $props();

	const isPlaceholder = $derived(!label && !Icon && !image);
</script>

<label
	class="tab press min-h-11 sm:min-h-10"
	class:cursor-progress={isPlaceholder}
	aria-hidden={isPlaceholder ? 'true' : undefined}
	aria-busy={isPlaceholder || undefined}
>
	<input
		type="radio"
		name="tabs"
		checked={isActive}
		tabindex={isPlaceholder ? -1 : undefined}
		aria-label={label ?? undefined}
		onclick={(event) => {
			if (isPlaceholder && !isActive) event.preventDefault();
		}}
		onchange={() => changeTab(id)}
	/>
	<div class="flex items-center gap-2">
		{#if Icon}
			<Icon class="size-4 shrink-0" aria-hidden="true" />
		{:else if image}
			<img
				src={image}
				alt=""
				width="16"
				height="16"
				loading="lazy"
				decoding="async"
				draggable="false"
				class="size-4 shrink-0 object-contain"
			/>
		{:else}
			<div class="skeleton inline-block h-4 w-4"></div>
		{/if}
		<span class:hidden={!isActive} class:md:flex={!isActive} class="items-center gap-1">
			{#if !label}
				<span class="skeleton inline-block h-3 w-16"></span>
			{:else}
				{label}
			{/if}
			{#if label && count === 0}
				(<span class="skeleton inline-block h-3 w-4"></span>)
			{:else if count !== null}
				<span class="tabular-nums">
					({$number(count, { format: 'compactShort' })})
				</span>
			{/if}
		</span>
	</div>
</label>
