<script lang="ts">
	import type { LateCounts } from '#lib/utils/usage.ts';

	import { formatProviders } from '#lib/providers/index.ts';
	import { pending } from '#lib/tools/pending.svelte.ts';
	import { movingCard, cardImage } from '#lib/seo.ts';
	import { filterBadges } from '#lib/utils/index.ts';
	import { withLateUses } from '#lib/utils/usage.ts';
	import { page } from '$app/state';
	import { _ } from 'svelte-i18n';

	import ProviderGroups from '#lib/components/ProviderGroups.svelte';
	import LoadError from '#lib/components/LoadError.svelte';
	import Streamed from '#lib/components/Streamed.svelte';
	import Seo from '#lib/components/Seo.svelte';

	let { data } = $props();

	const late = pending<LateCounts>(() => data.usage, {});
</script>

<Seo
	title={$_('global.paint')}
	path="/paint/global"
	pageType="CollectionPage"
	description={$_('landing.features.paints.description', {
		values: { providers: formatProviders(page.data.locale, page.data.paintProviders) }
	})}
	primaryImage={cardImage('paint-global')}
	movingImage={movingCard('paint-global')}
	breadcrumbs={[{ name: $_('navbar.paints') }]}
/>

{#snippet list(paints: Awaited<typeof data.paints> | null)}
	<ProviderGroups
		title={$_('global.paint')}
		placeholder={$_('search.paint')}
		items={paints}
		filter={filterBadges}
		linkPrefix="paint"
		nameKey="title"
	/>
{/snippet}

<Streamed value={data.paints}>
	{#snippet pending()}
		{@render list(null)}
	{/snippet}
	{#snippet ready(paints)}
		{#if paints.length}
			{@render list(withLateUses(paints, late.value))}
		{:else}
			<LoadError error={{ message: $_('status.503'), status: 503 }} />
		{/if}
	{/snippet}
	{#snippet failed(error)}
		<LoadError {error} />
	{/snippet}
</Streamed>
