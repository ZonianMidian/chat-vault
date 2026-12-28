<script lang="ts">
	import type { ChannelContent, EmoteBadge, UserData, SubTier } from '#lib/types/common.ts';
	import type { Emotes, Badges } from '#lib/types/common.ts';

	import { filterEmotes, filterBadges, UUID } from '#lib/utils/index.ts';
	import { type SortFields, effectiveSort } from '#lib/utils/sort.ts';
	import { getPreferences } from '#lib/tools/preferences.svelte.ts';
	import { ListView, arrange } from '#lib/tools/list.svelte.ts';
	import { recall, keep } from '#lib/tools/comeback.ts';
	import { locale, _ } from 'svelte-i18n';

	import SearchError from '#lib/components/SearchError.svelte';
	import FilterEmpty from '#lib/components/FilterEmpty.svelte';
	import ListToolbar from '#lib/components/ListToolbar.svelte';
	import ImageGrid from '#lib/components/ImageGrid.svelte';

	let {
		content,
		userData,
		provider
	}: { content: ChannelContent; userData: UserData; provider: string } = $props();

	interface Section {
		key: string;
		value: EmoteBadge | SubTier | null;
		tier?: number;
	}

	const tiers = $derived<Section[]>([
		{ key: 'follower', value: content.follower },
		{ key: 'sub', value: content.sub, tier: 1 },
		{ key: 'subT2', value: content.subT2, tier: 2 },
		{ key: 'subT3', value: content.subT3, tier: 3 },
		{ key: 'bits', value: content.bits },
		{ key: 'special_events', value: content.special },
		{ key: 'campaign', value: content.campaign }
	]);
	const groups = $derived(
		tiers.flatMap(({ key, value, tier }) => {
			if (!value) return [];
			const badges = [...value.badges];
			if (tier && 'flair' in value && value.flair)
				badges.unshift({
					id: 'flair',
					image: value.flair,
					title: $_('common.flair'),
					description: null,
					version: `${tier * 1000}/${userData.id}`,
					provider,
					animated: false
				});
			return value.emotes.length || badges.length
				? [{ key, tier, value: { ...value, badges } }]
				: [];
		})
	);

	const view = new ListView(getPreferences());
	let search = $state(recall<string>('search') ?? '');
	keep(() => ({ search }));
	const fields: SortFields<Emotes | Badges> = {
		name: (item) => ('name' in item ? item.name : [item.title, item.value].join(' ')),
		uses: (item) => item.uses,
		date: (item) => item.createdAt,
		id: (item) => item.id
	};
	const lists = $derived(groups.flatMap(({ value }) => [value.emotes, value.badges]));
	const options = $derived.by(() => {
		const options = view.options(lists.flat(), fields);
		const varies = (read: (item: Emotes | Badges) => unknown) =>
			lists.some((list) => list.some((item) => read(item) !== read(list[0])));
		const names = varies(fields.name);
		const sortModes = options.sortModes.filter(
			(mode) =>
				mode === 'default' ||
				(mode.startsWith('name')
					? names
					: mode.startsWith('uses')
						? varies((item) => item.uses)
						: varies((item) => item.createdAt))
		);
		return { ...options, sortModes, sort: effectiveSort(options.sort, sortModes) };
	});
	const found = $derived(
		groups
			.map(({ key, tier, value }) => ({
				key,
				tier,
				value: {
					...value,
					emotes: filterEmotes(value.emotes, search),
					badges: filterBadges(value.badges, search)
				}
			}))
			.filter(({ value }) => value.emotes.length || value.badges.length)
	);
	const sections = $derived(
		found.map((section) => {
			const { value } = section;

			return {
				...section,
				value: {
					...value,
					emotes: arrange(value.emotes, options, fields, $locale),
					badges: arrange(value.badges, options, fields, $locale)
				}
			};
		})
	);
	const showPoints = $derived(
		!!content.points && (userData.roles.isAffiliate || userData.roles.isPartner)
	);

	function getTitle({ key, value, tier }: Section): string {
		if (value && 'title' in value && value.title !== null) {
			return `${$_('set.tier', { values: { tier: tier || 1 } })}: ${value.title}`;
		}
		return $_(`set.${key}`);
	}
</script>

<div class="channel-content space-y-6">
	{#if groups.length}
		<ListToolbar label={$_('search.placeholder')} {view} {options} bind:search />
		{#if !found.length}<SearchError {search} onclear={() => (search = '')} />
		{:else if !sections.some(({ value }) => value.emotes.length || value.badges.length)}<FilterEmpty
				onclear={() => view.clear()}
			/>{/if}
	{/if}
	{#each sections as section (section.key)}
		{const { value } = $derived(section)}

		{#if value.emotes.length || value.badges.length}
			<section class="space-y-1">
				<h2 class="text-xl font-semibold">{getTitle(section)}</h2>

				<div class="space-y-4">
					{#if value.emotes.length > 0}
						<div>
							<h3
								class="text-muted mb-2 flex items-center gap-2 text-base font-medium"
							>
								<span>{$_('navbar.emotes')}</span>
								<span class="text-ink-secondary text-sm font-medium tabular-nums">
									{value.emotes.length}
								</span>
							</h3>
							<ImageGrid items={value.emotes} linkPrefix="emote" />
						</div>
					{/if}

					{#if value.badges.length > 0}
						<div class="space-y-4">
							<h3
								class="text-muted mb-2 flex items-center gap-2 text-base font-medium"
							>
								<span>{$_('navbar.badges')}</span>
								<span class="text-ink-secondary text-sm font-medium tabular-nums">
									{value.badges.length}
								</span>
							</h3>
							<ImageGrid
								items={value.badges}
								versionKey="version"
								linkPrefix="badge"
								nameKey="title"
							/>
						</div>
					{/if}
				</div>
			</section>
		{/if}
	{/each}

	{#if showPoints && content.points}
		<section class="space-y-1">
			<h2 class="text-xl font-semibold">{$_('channel.points')}</h2>

			<ImageGrid
				items={[
					{
						id: 'points',
						...content.points,
						owner: null,
						version: `${content.points.image.match(UUID)}/${userData.id}`,
						provider
					}
				]}
			/>
		</section>
	{/if}
</div>
