<script lang="ts">
	import type {
		ChannelProvider,
		ChannelData,
		EmoteBadge,
		Emotes,
		Set
	} from '#lib/types/common.ts';
	import type { SortFields } from '#lib/utils/sort.ts';

	import { providerName, providerLogo } from '#lib/providers/index.ts';
	import { getPreferences } from '#lib/tools/preferences.svelte.ts';
	import { ListView, arrange } from '#lib/tools/list.svelte.ts';
	import { filterEmotes, debounce } from '#lib/utils/index.ts';
	import { tooltip } from '#lib/tools/tooltip.svelte.ts';
	import { popover } from '#lib/tools/motion.ts';
	import { ChevronDown } from '@lucide/svelte';
	import { locale, _ } from 'svelte-i18n';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { untrack } from 'svelte';

	import Content from '#lib/components/channel/Content.svelte';
	import ListToolbar from '#lib/components/ListToolbar.svelte';
	import SearchError from '#lib/components/SearchError.svelte';
	import FilterEmpty from '#lib/components/FilterEmpty.svelte';
	import TabContent from '#lib/components/TabContent.svelte';
	import TabButton from '#lib/components/TabButton.svelte';
	import ImageGrid from '#lib/components/ImageGrid.svelte';
	import Marquee from '#lib/components/Marquee.svelte';
	import Tabs from '#lib/components/Tabs.svelte';

	let {
		channel,
		providers = [],
		isLoading = false
	}: {
		channel: ChannelData;
		providers?: ChannelProvider[];
		isLoading?: boolean;
	} = $props();

	const placeholderCount = 3;
	const menuPrefix = $props.id();

	const user = $derived(channel.user);
	const native = $derived(channel.content);

	const available = $derived(providers.filter((provider) => provider.sets?.length));

	const hasNative = $derived(
		[
			native.follower,
			native.bits,
			native.sub,
			native.subT2,
			native.subT3,
			native.special,
			native.campaign
		].some(
			(tier: EmoteBadge | null) => (tier?.emotes.length ?? 0) + (tier?.badges.length ?? 0) > 0
		)
	);

	// The URL hash picks others once mounted, these are in the HTML when the list arrived with it
	let activeTab = $state<string>(untrack(getDefaultTab));
	let currentSets = $state.raw<Record<string, Set>>(
		untrack(() =>
			Object.fromEntries(
				available.flatMap((entry) => {
					const set = getMainSet(entry);
					return set ? [[entry.provider, set]] : [];
				})
			)
		)
	);
	let searches = $state<Record<string, string>>({});
	let openSetMenu = $state<string | null>(null);
	const setMenuEls: Record<string, HTMLElement | undefined> = {};
	const setTriggerEls: Record<string, HTMLButtonElement | undefined> = {};

	const view = new ListView(getPreferences());

	const fields: SortFields<Emotes> = {
		name: (emote) => emote.name,
		uses: (emote) => emote.uses,
		date: (emote) => emote.createdAt,
		id: (emote) => emote.id
	};

	const lists = $derived(
		Object.fromEntries(
			available.map(({ provider }) => {
				const all = currentSets[provider]?.emotes ?? [];
				const options = view.options(all, fields);
				const found = filterEmotes(all, searches[provider] ?? '');

				return [
					provider,
					{ all, options, found, emotes: arrange(found, options, fields, $locale) }
				];
			})
		)
	);

	const setTitle = (set: Set | undefined): string =>
		set?.name ?? $_('set.title', { values: { user: user.username } });

	function getMainSet(provider: ChannelProvider): Set | null {
		return provider.sets.find((set) => set.mainSet) || provider.sets[0] || null;
	}

	function getDefaultTab(): string {
		if (hasNative) return channel.provider;

		const withEmotes = available.find((provider) =>
			provider.sets.some((set) => set.emotes?.length > 0)
		);

		return (withEmotes ?? available[0])?.provider ?? channel.provider;
	}

	function parseHash(): {
		provider: ChannelProvider | null;
		setId: string | null;
		query: string;
	} {
		const [hashPart = '', queryPart = ''] = window.location.hash.slice(1).split('?');
		const [name, ...setParts] = hashPart.split('-');

		return {
			provider: available.find((provider) => provider.provider === name) ?? null,
			setId: setParts.length ? setParts.join('-') : null,
			query: new URLSearchParams(queryPart).get('q') ?? ''
		};
	}

	function updateUrl(): void {
		const provider = available.find((item) => item.provider === activeTab);
		const login = page.params.login;
		if (!login) return;

		let url = resolve('/channel/[provider]/[login]', {
			provider: channel.provider,
			login
		});

		if (provider) {
			const set = currentSets[activeTab];
			const query = searches[activeTab]?.trim();

			url += `#${activeTab}`;
			if (set && set.id !== getMainSet(provider)?.id) url += `-${set.id}`;
			if (query) url += `?q=${encodeURIComponent(query)}`;
		}

		try {
			goto(url, { shallow: true, replace: true });
		} catch {
			// Shallow navigation can reject if aborted during a page transition
		}
	}

	function applyHash(): void {
		const hash = parseHash();

		const sets: Record<string, Set> = {};
		const queries: Record<string, string> = {};

		for (const provider of available) {
			const selected =
				provider === hash.provider
					? provider.sets.find((set) => set.id === hash.setId)
					: currentSets[provider.provider];

			const set = selected ?? getMainSet(provider);
			if (!set) continue;

			sets[provider.provider] = set;
			queries[provider.provider] =
				provider === hash.provider ? hash.query : (searches[provider.provider] ?? '');
		}

		currentSets = sets;
		searches = queries;
		activeTab = hash.provider?.provider ?? getDefaultTab();

		updateUrl();
	}

	const typedUrl = debounce(updateUrl, 300);

	function changeSearch(provider: string, value: string): void {
		searches[provider] = value;
		if (value) typedUrl();
		else {
			typedUrl.cancel();
			updateUrl();
		}
	}

	function closeSetMenu(restoreFocus = false) {
		const name = openSetMenu;
		openSetMenu = null;
		if (restoreFocus && name) setTriggerEls[name]?.focus();
	}

	function changeSet(providerKey: string, newSet: Set): void {
		currentSets = { ...currentSets, [providerKey]: newSet };
		searches[providerKey] = '';
		closeSetMenu(true);
		updateUrl();
	}

	function changeTab(tabId: string): void {
		activeTab = tabId;
		openSetMenu = null;
		updateUrl();
	}

	function handlePointerDown(event: PointerEvent) {
		if (!openSetMenu) return;
		const container = setMenuEls[openSetMenu];
		if (container && !container.contains(event.target as Node)) {
			openSetMenu = null;
		}
	}

	function handleWindowKeydown(event: KeyboardEvent) {
		if (event.key === 'Escape' && openSetMenu) {
			closeSetMenu(true);
		}
	}

	$effect(() => {
		void available;
		if (isLoading) return;

		untrack(applyHash);
	});

	$effect(() => () => typedUrl.cancel());
</script>

<svelte:window
	onpointerdown={handlePointerDown}
	onkeydown={handleWindowKeydown}
	onhashchange={() => {
		if (!isLoading) applyHash();
	}}
/>

{#snippet providerIcon(name: string, className = '')}
	<img
		src={providerLogo(name)}
		alt=""
		width="32"
		height="32"
		loading="lazy"
		decoding="async"
		draggable="false"
		class="h-8 w-8 {className}"
	/>
{/snippet}

{#if isLoading && !hasNative}
	<Tabs>
		{#snippet tabs()}
			{#each Array.from({ length: placeholderCount }, (_, i) => i) as i (i)}
				<TabButton id="placeholder-{i}" isActive={i === 0} changeTab={() => {}} />
			{/each}
		{/snippet}
		{#snippet content()}
			<TabContent isActive={true}>
				<ImageGrid isLoading={true} placeholderCount={36} />
			</TabContent>
		{/snippet}
	</Tabs>
{:else if hasNative || available.length}
	<Tabs>
		{#snippet tabs()}
			{#if hasNative}
				<TabButton
					label={providerName(channel.provider)}
					isActive={activeTab === channel.provider}
					image={providerLogo(channel.provider)}
					id={channel.provider}
					{changeTab}
				/>
			{/if}

			{#each available as provider (provider.provider)}
				<TabButton
					count={currentSets[provider.provider]?.emotes?.length || null}
					label={providerName(provider.provider)}
					isActive={activeTab === provider.provider}
					image={providerLogo(provider.provider)}
					id={provider.provider}
					{changeTab}
				/>
			{/each}

			{#if isLoading}
				{#each Array.from({ length: placeholderCount - 1 }, (_, i) => i) as i (i)}
					<TabButton id="placeholder-{i}" isActive={false} changeTab={() => {}} />
				{/each}
			{/if}
		{/snippet}

		{#snippet content()}
			{#if hasNative}
				<TabContent isActive={activeTab === channel.provider}>
					<Content content={native} userData={user} provider={channel.provider} />
				</TabContent>
			{/if}

			{#each available as provider (provider.provider)}
				{const name = $derived(provider.provider)}
				{const providerLabel = $derived(providerName(name))}
				{const currentSet = $derived(currentSets[name])}
				{const query = $derived(searches[name] ?? '')}
				{const list = $derived(lists[name])}
				{const setMenuId = $derived(`${menuPrefix}-${name}`)}

				<TabContent isActive={activeTab === name}>
					<div
						class="flex w-full flex-col items-center space-y-3 md:flex-row md:items-center md:space-y-0 md:space-x-4"
					>
						<div
							class="flex max-w-full min-w-0 flex-1 flex-col items-center gap-2 md:flex-row"
						>
							{#if currentSet?.source}
								<a
									target="_blank"
									href={currentSet.source}
									rel="external noopener noreferrer"
									aria-label={providerLabel}
									{@attach tooltip(() => ({ title: providerLabel }))}
									class="still:transition-none inline-flex shrink-0 transition-[opacity,transform] duration-150 hover:scale-[1.04] hover:opacity-85 active:scale-[0.96]"
								>
									{@render providerIcon(name)}
								</a>
							{:else}
								{@render providerIcon(name, 'shrink-0')}
							{/if}
							<h2 class="shrink-0 text-2xl font-semibold">
								{$_('set.label')}:
							</h2>
							<div class="flex min-w-0 items-center justify-center gap-2">
								<a
									href={currentSet
										? resolve('/set/[provider]/[id]', {
												provider: name,
												id: currentSet.id
											})
										: undefined}
									class="link text-ink-accent hover:text-ink-primary min-w-0 text-center text-2xl font-semibold text-balance wrap-break-word transition-colors md:text-left"
								>
									{setTitle(currentSet)}
								</a>
								{#if provider.sets.length > 1}
									<div bind:this={setMenuEls[name]} class="relative shrink-0">
										<button
											bind:this={setTriggerEls[name]}
											type="button"
											class="btn press btn-surface btn-sm min-h-11 min-w-11 sm:min-h-8 sm:min-w-8"
											aria-label={$_('set.select')}
											aria-controls={setMenuId}
											aria-expanded={openSetMenu === name}
											aria-haspopup="listbox"
											{@attach tooltip(() =>
												openSetMenu === name
													? null
													: { title: $_('set.select') }
											)}
											onclick={() =>
												(openSetMenu = openSetMenu === name ? null : name)}
										>
											<ChevronDown
												class="still:transition-none h-4 w-4 transition-transform duration-200 {openSetMenu ===
												name
													? 'rotate-180'
													: ''}"
												aria-hidden="true"
											/>
										</button>

										{#if openSetMenu === name}
											<div
												id={setMenuId}
												role="listbox"
												aria-label={$_('set.select')}
												transition:popover
												class="bg-base-300 rounded-box border-base-content/10 shadow-popover absolute right-0 z-20 mt-2 max-h-60 w-64 max-w-[calc(100vw-2rem)] space-y-1 overflow-y-auto border p-2"
											>
												{#each provider.sets as set (set.id)}
													{const active = $derived(
														currentSet?.id === set.id
													)}
													<button
														type="button"
														role="option"
														aria-selected={active}
														class="btn press btn-sm btn-block h-auto min-h-9 items-center justify-between gap-2 py-1.5 text-left {active
															? 'btn-active bg-info text-info-content'
															: 'btn-ghost hover:bg-accent hover:text-accent-content'}"
														onclick={() => changeSet(name, set)}
													>
														<span class="min-w-0 flex-1">
															<Marquee
																text={setTitle(set)}
																class="mx-0 font-medium"
															/>
														</span>
														<span
															class="shrink-0 text-xs tabular-nums opacity-75"
														>
															({set.emotes?.length ?? 0})
														</span>
													</button>
												{/each}
											</div>
										{/if}
									</div>
								{/if}
							</div>
						</div>
						{#if list}
							<ListToolbar
								class="md:ml-auto"
								label={$_('search.emote')}
								search={query}
								{view}
								options={list.options}
								onsearch={(value) => changeSearch(name, value)}
							/>
						{/if}
					</div>

					{#if list}
						<p class="mt-2 text-center md:text-left">
							<span class="text-ink-secondary text-sm font-medium tabular-nums">
								{list.emotes.length === list.all.length
									? $_('common.count.emotes', {
											values: { count: list.all.length }
										})
									: $_('filters.shown', {
											values: {
												shown: list.emotes.length,
												total: $_('common.count.emotes', {
													values: { count: list.all.length }
												})
											}
										})}
							</span>
						</p>

						<p class="sr-only" role="status" aria-live="polite">
							{#if query.trim()}
								{$_('search.results', { values: { count: list.emotes.length } })}
							{/if}
						</p>
					{/if}

					<div class="divider my-4"></div>
					{#if !list || list.found.length === 0}
						<SearchError search={query} onclear={() => changeSearch(name, '')} />
					{:else if list.emotes.length === 0}
						<FilterEmpty onclear={() => view.clear()} />
					{:else}
						<ImageGrid items={list.emotes} linkPrefix="emote" />
					{/if}
				</TabContent>
			{/each}
		{/snippet}
	</Tabs>
{/if}
