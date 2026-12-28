<script lang="ts">
	import type {
		Variant,
		Badges,
		Emotes,
		Origin,
		Paints,
		Badge,
		Emote,
		Paint
	} from '#lib/types/common.ts';
	import type { FileSizes } from '#lib/components/details/Images.svelte';

	import { WandSparkles, BookText, Images, Globe, Users, Info } from '@lucide/svelte';
	import { recall, keep } from '#lib/tools/comeback.ts';
	import { appear, rise } from '#lib/tools/motion.ts';
	import { _ } from 'svelte-i18n';

	import ChannelsTab from '#lib/components/details/tabs/Channels.svelte';
	import RelatedTab from '#lib/components/details/tabs/Related.svelte';
	import GlobalsTab from '#lib/components/details/tabs/Globals.svelte';
	import OriginTab from '#lib/components/details/tabs/Origin.svelte';
	import InfoTab from '#lib/components/details/tabs/Info.svelte';
	import ImageList from '#lib/components/details/Images.svelte';
	import Owner from '#lib/components/details/Owner.svelte';
	import TabButton from '#lib/components/TabButton.svelte';
	import Tabs from '#lib/components/Tabs.svelte';

	let {
		type,
		provider,
		item = null,
		userDisplay = null,
		createdAt = null,
		deletedAt = null,
		related = [],
		variants = [],
		origins = [],
		relatedLoading = false,
		variantsLoading = false,
		originLoading = false,
		globals = [],
		globalsLoading = false,
		fileSizes = null
	}: {
		type: 'emote' | 'badge' | 'paint';
		provider: string;
		item?: Emote | Badge | Paint | null;
		userDisplay?: 'tab' | 'count' | null;
		createdAt?: Date | string | null;
		deletedAt?: Date | string | null;
		related?: Emotes[] | Badges[];
		variants?: Variant[];
		origins?: Origin[];
		relatedLoading?: boolean;
		variantsLoading?: boolean;
		originLoading?: boolean;
		/** Other global items of the provider */
		globals?: Badges[] | Paints[];
		globalsLoading?: boolean;
		fileSizes?: Promise<FileSizes> | FileSizes;
	} = $props();

	let activeTab = $state(recall<string>('tab') ?? 'info');
	keep(() => ({ tab: activeTab }));

	const emote = $derived(type === 'emote' ? (item as Emote | null) : null);
	const channelsTotal = $derived(emote?.channels?.total ?? 0);
	const usersTotal = $derived(userDisplay === 'tab' && item && 'uses' in item ? item.uses : null);

	const showChannels = $derived(channelsTotal > 0);
	const showRelated = $derived(related.length > 0);
	const showVariants = $derived(variants.length > 0);
	const showOrigin = $derived(origins.length > 0);
	const showGlobals = $derived(globals.length > 0);

	const changeTab = (id: string) => (activeTab = id);
</script>

<div class="container-general">
	<div
		class="bg-neutral border-base-content/10 mx-auto w-full max-w-7xl space-y-6 rounded-xl border p-4 shadow-xs sm:p-6"
	>
		<Owner owner={item?.owner ?? null} {provider} source={item?.source} isLoading={!item} />

		<div class="text-center">
			{#if !item}
				<div class="skeleton mx-auto h-10 w-48"></div>
			{:else}
				<h1
					in:appear
					class="text-base-content mt-2 text-3xl font-semibold tracking-tight wrap-break-word"
				>
					{item.name}
				</h1>
			{/if}
			<div class="mt-2 flex flex-wrap justify-center gap-2">
				{#if !item}
					{#each [0, 1] as index (index)}
						<div class="skeleton h-4 w-16"></div>
					{/each}
				{:else}
					{#each item.tags ?? [] as tag, i (i)}
						<div
							in:rise={{ index: i }}
							class="badge badge-sm bg-pink/12 text-ink-pink border-pink/20 font-medium"
						>
							{tag}
						</div>
					{/each}
				{/if}
			</div>
		</div>

		<ImageList
			zero_width={emote?.zero_width ?? false}
			global={item?.global ?? false}
			unapproved={!!emote && emote.approved === false && !emote.deleted}
			images={item && 'images' in item ? item.images : []}
			paint={item && 'style' in item ? item.style : null}
			color={item && 'color' in item ? item.color : undefined}
			name={item?.name ?? ''}
			isLoading={!item}
			{fileSizes}
			{provider}
			{type}
		/>

		<Tabs>
			{#snippet tabs()}
				<TabButton
					id="info"
					label={$_('common.info.label')}
					icon={Info}
					isActive={activeTab === 'info'}
					{changeTab}
				/>

				{#if showChannels}
					<TabButton
						id="channels"
						label={$_('navbar.channels')}
						icon={Users}
						count={channelsTotal}
						isActive={activeTab === 'channels'}
						{changeTab}
					/>
				{:else if usersTotal}
					<TabButton
						id="users"
						label={$_('badge.info.users')}
						icon={Users}
						count={usersTotal}
						isActive={activeTab === 'users'}
						{changeTab}
					/>
				{/if}

				{#if showRelated}
					<TabButton
						id="related"
						label={$_('common.info.related')}
						icon={Images}
						count={related.length}
						isActive={activeTab === 'related'}
						{changeTab}
					/>
				{:else if item && relatedLoading}
					<TabButton id="placeholder-related" isActive={false} changeTab={() => {}} />
				{/if}

				{#if showVariants}
					<TabButton
						id="variants"
						label={$_('emote.variants.label')}
						icon={WandSparkles}
						count={variants.length}
						isActive={activeTab === 'variants'}
						{changeTab}
					/>
				{:else if item && variantsLoading}
					<TabButton id="placeholder-variants" isActive={false} changeTab={() => {}} />
				{/if}

				{#if showOrigin}
					<TabButton
						id="origin"
						label={$_('emote.origin.label')}
						icon={BookText}
						isActive={activeTab === 'origin'}
						{changeTab}
					/>
				{:else if item && originLoading}
					<TabButton id="placeholder-origin" isActive={false} changeTab={() => {}} />
				{/if}

				{#if showGlobals}
					<TabButton
						id="globals"
						label={$_('common.info.others')}
						icon={Globe}
						isActive={activeTab === 'globals'}
						{changeTab}
					/>
				{:else if item && globalsLoading}
					<TabButton id="placeholder-globals" isActive={false} changeTab={() => {}} />
				{/if}
			{/snippet}

			{#snippet content()}
				<InfoTab
					isActive={activeTab === 'info'}
					showUserCount={userDisplay === 'count'}
					{item}
					{createdAt}
					{deletedAt}
					{type}
				/>

				{#if showChannels && emote}
					<ChannelsTab
						isActive={activeTab === 'channels'}
						id={emote.id}
						initial={emote.channels}
						{provider}
					/>
				{:else if usersTotal && item}
					<ChannelsTab
						isActive={activeTab === 'users'}
						id={item.id}
						kind={type === 'paint' ? 'paint' : 'badge'}
						{provider}
					/>
				{/if}

				{#if showRelated && type !== 'paint'}
					<RelatedTab isActive={activeTab === 'related'} items={related} {type} />
				{/if}

				{#if showVariants}
					<RelatedTab
						isActive={activeTab === 'variants'}
						items={variants}
						type="emote"
						logo={false}
					/>
				{/if}

				{#if showOrigin}
					<OriginTab isActive={activeTab === 'origin'} {origins} />
				{/if}

				{#if showGlobals && type !== 'emote'}
					<GlobalsTab isActive={activeTab === 'globals'} items={globals} {type} />
				{/if}
			{/snippet}
		</Tabs>
	</div>
</div>
