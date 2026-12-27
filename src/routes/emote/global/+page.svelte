<script lang="ts">
	import { collectionSchema, movingCard, cardImage } from '#lib/seo.ts';
	import { withStatus } from '#lib/utils/filters.ts';
	import { filterEmotes } from '#lib/utils/index.ts';
	import { page } from '$app/state';
	import { _ } from 'svelte-i18n';

	import ProviderGroups from '#lib/components/ProviderGroups.svelte';
	import LoadError from '#lib/components/LoadError.svelte';
	import Streamed from '#lib/components/Streamed.svelte';
	import Seo from '#lib/components/Seo.svelte';

	let { data } = $props();
	const schema = $derived(
		Array.isArray(data.emotes)
			? collectionSchema(withStatus(data.emotes, []), {
					origin: page.data.origin,
					url: `${page.data.origin}/emote/global`,
					name: $_('global.emote'),
					description: $_('landing.features.emotes.description'),
					section: 'emote'
				})
			: null
	);
</script>

<Seo
	title={$_('global.emote')}
	path="/emote/global"
	pageType="CollectionPage"
	description={$_('landing.features.emotes.description')}
	primaryImage={cardImage('emote-global')}
	movingImage={movingCard('emote-global')}
	breadcrumbs={[{ name: $_('navbar.emotes'), path: '/emote' }, { name: $_('global.emote') }]}
	{schema}
/>

{#snippet list(emotes: Awaited<typeof data.emotes> | null)}
	<ProviderGroups
		title={$_('global.emote')}
		placeholder={$_('search.emote')}
		items={emotes}
		filter={filterEmotes}
		linkPrefix="emote"
		placeholderGroups={4}
	/>
{/snippet}

<Streamed value={data.emotes}>
	{#snippet pending()}
		{@render list(null)}
	{/snippet}
	{#snippet ready(emotes)}
		{#if emotes.length}
			{@render list(emotes)}
		{:else}
			<LoadError error={{ message: $_('status.503'), status: 503 }} />
		{/if}
	{/snippet}
	{#snippet failed(error)}
		<LoadError {error} />
	{/snippet}
</Streamed>
