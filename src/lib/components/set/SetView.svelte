<script lang="ts">
	import type { Emotes, Set } from '#lib/types/common.ts';
	import type { SortFields } from '#lib/utils/sort.ts';

	import { getPreferences } from '#lib/tools/preferences.svelte.ts';
	import { ListView, arrange } from '#lib/tools/list.svelte.ts';
	import { providerName } from '#lib/providers/index.ts';
	import { getChannelPath } from '#lib/utils/text.ts';
	import { filterEmotes } from '#lib/utils/index.ts';
	import { appear } from '#lib/tools/motion.ts';
	import { locale, _ } from 'svelte-i18n';
	import { setSchema } from '#lib/seo.ts';
	import { page } from '$app/state';

	import ListToolbar from '#lib/components/ListToolbar.svelte';
	import SearchError from '#lib/components/SearchError.svelte';
	import FilterEmpty from '#lib/components/FilterEmpty.svelte';
	import ImageGrid from '#lib/components/ImageGrid.svelte';
	import Owner from '#lib/components/set/Owner.svelte';
	import Seo from '#lib/components/Seo.svelte';

	let {
		provider,
		set = null
	}: {
		provider: string;
		set?: Set | null;
	} = $props();

	const view = new ListView(getPreferences(), page.url.searchParams);

	const fields: SortFields<Emotes> = {
		name: (emote) => emote.name,
		uses: (emote) => emote.uses,
		channels: (emote) => emote.channelCount,
		date: (emote) => emote.createdAt
	};

	let search = $state('');

	const all = $derived(set?.emotes ?? []);
	const options = $derived(view.options(all, fields));
	const found = $derived(filterEmotes(all, search));
	const emotes = $derived(arrange(found, options, fields, $locale));
	const searching = $derived(search.trim().length > 0);

	const counter = $derived.by(() => {
		const total = $_('common.count.emotes', { values: { count: all.length } });
		return emotes.length === all.length
			? total
			: $_('filters.shown', { values: { shown: emotes.length, total } });
	});

	const title = $derived(
		set ? (set.name ?? $_('set.title', { values: { user: set.owner?.username ?? '' } })) : null
	);

	const subtitle = $derived(
		set?.subtitle ? $_(set.subtitle, { values: { tier: set.tier ?? '' } }) : null
	);

	const fullTitle = $derived(title && subtitle ? `${title} - ${subtitle}` : title);

	const description = $derived(
		set
			? [
					`[${providerName(set.provider)}]`,
					`👤 ${set.owner?.username}`,
					`🖼️ ${set.emotes.length}`
				]
					.filter(Boolean)
					.join(' · ')
			: null
	);

	const schema = $derived(
		set && fullTitle
			? setSchema(set, {
					origin: page.url.origin,
					url: page.url.origin + page.url.pathname,
					name: fullTitle,
					description
				})
			: null
	);
</script>

{#if set}
	<Seo
		title={`${$_('set.label')}: ${fullTitle}`}
		path={page.url.pathname}
		image={set.owner?.avatar}
		primaryImage={set.owner?.avatar
			? { url: set.owner.avatar, caption: set.owner.username ?? fullTitle }
			: null}
		pageType="CollectionPage"
		source={set.source}
		breadcrumbs={[
			{ name: $_('navbar.emotes'), path: '/emote' },
			set.owner?.username
				? { name: set.owner.username, path: getChannelPath(set.owner) }
				: null,
			{ name: fullTitle ?? set.id }
		].filter((crumb) => crumb !== null)}
		{description}
		{schema}
	/>
{:else}
	<Seo title={$_('set.label')} pageType="CollectionPage" />
{/if}

<div class="container-general">
	<div
		class="bg-neutral border-base-content/10 mx-auto w-full max-w-7xl space-y-6 rounded-xl border p-4 shadow-xs sm:p-6"
	>
		<div
			class="mb-6 flex w-full flex-col items-center space-y-3 sm:flex-row sm:items-center sm:space-y-0 sm:space-x-4"
		>
			<div class="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2">
				{#if !set}
					<div class="skeleton h-10 w-64"></div>
				{:else}
					<h1
						in:appear
						class="text-3xl font-semibold tracking-tight wrap-break-word sm:text-left sm:text-4xl"
					>
						{title}
					</h1>
					{#if subtitle}
						<span in:appear class="text-muted text-xl font-semibold sm:text-2xl">
							{subtitle}
						</span>
					{/if}
					<p in:appear class="mt-1 basis-full">
						<span class="text-ink-secondary text-sm font-medium tabular-nums">
							{counter}
						</span>
					</p>
				{/if}
			</div>
			<ListToolbar label={$_('search.emote')} {view} {options} bind:search />
		</div>

		<p class="sr-only" role="status" aria-live="polite">
			{#if searching && set}
				{$_('search.results', { values: { count: emotes.length } })}
			{/if}
		</p>

		<div class="bg-base-100 rounded-lg p-4">
			<Owner {provider} owner={set?.owner} source={set?.source} isLoading={!set} />
			<div class="divider my-4"></div>
			{#if !set}
				<ImageGrid isLoading={true} placeholderCount={36} />
			{:else if found.length === 0}
				<SearchError {search} onclear={() => (search = '')} />
			{:else if emotes.length === 0}
				<FilterEmpty onclear={() => view.clear()} />
			{:else}
				<ImageGrid items={emotes} linkPrefix="emote" />
			{/if}
		</div>
	</div>
</div>
