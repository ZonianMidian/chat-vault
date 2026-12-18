<script lang="ts">
	import { ScanSearch, Globe } from '@lucide/svelte';
	import { appear } from '#lib/tools/motion.ts';
	import { resolve } from '$app/paths';
	import { _ } from 'svelte-i18n';

	let { type }: { type: 'emote' | 'badge' | 'channel' } = $props();
</script>

<div in:appear class="mx-auto grid w-full max-w-3xl grid-cols-1 gap-6 md:grid-cols-2">
	<a
		href={type === 'badge' ? resolve('/badge/global') : resolve('/emote/global')}
		class="card bg-neutral hover:bg-base-200 border-base-content/10 group press rounded-xl border"
	>
		<div
			class="card-body flex flex-col items-center justify-center gap-4 px-6 py-10 text-center"
		>
			<div
				class="bg-accent/15 text-ink-accent still:transition-none rounded-lg p-4 transition-transform duration-180 group-hover:-translate-y-0.5"
			>
				<Globe class="size-8" aria-hidden="true" />
			</div>
			<span class="card-title text-base-content text-xl font-semibold">
				{$_(`global.${type}`)}
			</span>
		</div>
	</a>

	<a
		href={type === 'channel' ? resolve('/channel/search') : resolve('/emote/search')}
		class="card bg-neutral hover:bg-base-200 border-base-content/10 group press rounded-xl border"
	>
		<div
			class="card-body flex flex-col items-center justify-center gap-4 px-6 py-10 text-center"
		>
			<div
				class="bg-info/15 text-ink-info still:transition-none rounded-lg p-4 transition-transform duration-180 group-hover:-translate-y-0.5"
			>
				<ScanSearch class="size-8" aria-hidden="true" />
			</div>
			<span class="card-title text-base-content text-xl font-semibold">
				{$_(`search.${type}`)}
			</span>
		</div>
	</a>
</div>
