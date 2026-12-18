<script lang="ts">
	import type { CountKind } from '#lib/tools/tooltip.svelte.ts';

	import { MessageSquareText, Users, Tv } from '@lucide/svelte';
	import { number, _ } from 'svelte-i18n';

	let {
		count,
		compact = false,
		kind = 'uses'
	}: { count: number; compact?: boolean; kind?: CountKind } = $props();

	const icons = { uses: MessageSquareText, users: Users, channels: Tv };

	const Icon = $derived(icons[kind]);
	const full = $derived(
		$_(`common.count.${kind}`, { values: { count, amount: $number(count) } })
	);
</script>

<span
	class="bg-peach/12 text-base-content inline-flex items-center gap-1 rounded-sm px-1.5 py-0.5 text-xs leading-tight font-medium whitespace-nowrap tabular-nums"
>
	<Icon class="text-ink-peach h-3 w-3 shrink-0" aria-hidden="true" />
	{#if compact}
		<span aria-hidden="true">{$number(count, { notation: 'compact' })}</span>
		<span class="sr-only">{full}</span>
	{:else}
		{full}
	{/if}
</span>
