<script lang="ts">
	import { Construction } from '@lucide/svelte';
	import { _ } from 'svelte-i18n';

	let { heading = 'h2' }: { heading?: 'h1' | 'h2' } = $props();
</script>

<div class="container mx-auto px-4 py-6 md:px-8 lg:px-16">
	<div
		role="status"
		class="bg-warning/10 border-warning/30 mx-auto flex min-h-60 max-w-7xl flex-col items-center justify-center gap-4 rounded-xl border p-8 text-center"
	>
		<Construction class="text-ink-warning size-12" aria-hidden="true" />
		<svelte:element this={heading} class="text-base-content text-2xl font-semibold">
			{$_('construction.title')}
		</svelte:element>
		<p class="text-muted max-w-md">{$_('construction.description')}</p>
	</div>
</div>
