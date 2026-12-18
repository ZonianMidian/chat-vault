<script lang="ts">
	import type { ResolvedPathname } from '$app/types';
	import type { Component } from 'svelte';

	import { _ } from 'svelte-i18n';

	let {
		label,
		content = null,
		icon: Icon = null,
		internalHref = null,
		externalHref = null,
		valueClass = ''
	}: {
		label: string;
		content?: string | null;
		icon?: Component<{ class?: string; 'aria-hidden'?: 'true' }> | null;
		internalHref?: ResolvedPathname | null;
		externalHref?: string | null;
		valueClass?: string;
	} = $props();

	const resolvedValueClass = $derived(
		valueClass ||
			(internalHref || externalHref
				? 'text-ink-accent link hover:text-ink-primary'
				: 'text-base-content')
	);
</script>

{#snippet body()}
	{#if Icon}
		<Icon class="text-muted h-4 w-4 shrink-0" aria-hidden="true" />
	{/if}

	<div>
		<span class="text-muted">{$_(label)}:</span>
		<span
			class="still:transition-none font-medium tabular-nums transition-colors duration-150 {resolvedValueClass}"
		>
			{content}
		</span>
	</div>
{/snippet}

<li class="w-fit">
	{#if internalHref}
		<a href={internalHref}>
			{@render body()}
		</a>
	{:else if externalHref}
		<a href={externalHref} target="_blank" rel="external noopener noreferrer">
			{@render body()}
		</a>
	{:else}
		<span class="cursor-default hover:bg-transparent active:bg-transparent">
			{@render body()}
		</span>
	{/if}
</li>
