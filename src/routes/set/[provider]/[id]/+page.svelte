<script lang="ts">
	import type { LateCounts } from '#lib/utils/usage.ts';

	import { pending } from '#lib/tools/pending.svelte.ts';
	import { withSetCounts } from '#lib/utils/usage.ts';

	import LoadError from '#lib/components/LoadError.svelte';
	import SetView from '#lib/components/set/SetView.svelte';

	let { data } = $props();

	// Counts that missed the server's deadline
	const late = pending<LateCounts>(() => data.usage, {});
</script>

{#key `${data.provider}/${data.id}`}
	{#await data.set}
		<SetView provider={data.provider} />
	{:then set}
		<SetView provider={data.provider} set={withSetCounts(set, late.value)} />
	{:catch error}
		<LoadError {error} />
	{/await}
{/key}
