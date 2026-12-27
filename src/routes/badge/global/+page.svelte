<script lang="ts">
	import type { LateCounts } from '#lib/utils/usage.ts';

	import { collectionSchema, movingCard, cardImage } from '#lib/seo.ts';
	import { withLateUses, badgeKey } from '#lib/utils/usage.ts';
	import { pending } from '#lib/tools/pending.svelte.ts';
	import { withStatus } from '#lib/utils/filters.ts';
	import { filterBadges } from '#lib/utils/index.ts';
	import { page } from '$app/state';
	import { _ } from 'svelte-i18n';

	import ProviderGroups from '#lib/components/ProviderGroups.svelte';
	import LoadError from '#lib/components/LoadError.svelte';
	import Streamed from '#lib/components/Streamed.svelte';
	import Seo from '#lib/components/Seo.svelte';

	let { data } = $props();

	// Counts that missed the server's deadline
	const late = pending<LateCounts>(() => data.usage, {});
	const schema = $derived(
		Array.isArray(data.badges)
			? collectionSchema(withStatus(data.badges, []), {
					origin: page.data.origin,
					url: `${page.data.origin}/badge/global`,
					name: $_('global.badge'),
					description: $_('landing.features.badges.description'),
					section: 'badge'
				})
			: null
	);
</script>

<Seo
	title={$_('global.badge')}
	path="/badge/global"
	pageType="CollectionPage"
	description={$_('landing.features.badges.description')}
	primaryImage={cardImage('badge-global')}
	movingImage={movingCard('badge-global')}
	breadcrumbs={[{ name: $_('navbar.badges') }]}
	{schema}
/>

{#snippet list(badges: Awaited<typeof data.badges> | null)}
	<ProviderGroups
		title={$_('global.badge')}
		placeholder={$_('search.badge')}
		items={badges}
		filter={filterBadges}
		linkPrefix="badge"
		versionKey="version"
		nameKey="title"
	/>
{/snippet}

<Streamed value={data.badges}>
	{#snippet pending()}
		{@render list(null)}
	{/snippet}
	{#snippet ready(badges)}
		{#if badges.length}
			{@render list(withLateUses(badges, late.value, badgeKey))}
		{:else}
			<LoadError error={{ message: $_('status.503'), status: 503 }} />
		{/if}
	{/snippet}
	{#snippet failed(error)}
		<LoadError {error} />
	{/snippet}
</Streamed>
