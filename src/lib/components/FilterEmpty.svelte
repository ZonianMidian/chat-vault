<script lang="ts">
	import { appear } from '#lib/tools/motion.ts';
	import { FunnelX } from '@lucide/svelte';
	import { _ } from 'svelte-i18n';

	let { onclear }: { onclear: () => void } = $props();
</script>

<div
	in:appear
	role="status"
	class="bg-base-100 rounded-box flex flex-col items-center justify-center gap-3 px-6 py-12 text-center"
>
	<div class="bg-warning/15 text-ink-warning rounded-lg p-3">
		<FunnelX class="h-7 w-7" aria-hidden="true" />
	</div>
	<p class="text-base font-medium">{$_('filters.empty')}</p>
	<button type="button" class="btn press btn-sm btn-primary" onclick={onclear}>
		{$_('filters.reset')}
	</button>
</div>
