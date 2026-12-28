<script lang="ts">
	import type {
		EmoteSearchOptions,
		EmoteSearchResult,
		EmoteFormat,
		SearchEmote,
		EmoteSort
	} from '#lib/emotes/search.ts';
	import type { DropdownOption } from '#lib/components/OptionDropdown.svelte';
	import type { ProviderId } from '#lib/providers/index.ts';
	import type { LateCounts } from '#lib/utils/usage.ts';

	import {
		Image as ImageIcon,
		CalendarArrowDown,
		CalendarArrowUp,
		TriangleAlert,
		ArrowDownAZ,
		ArrowDownZA,
		ArrowUpDown,
		RotateCcw,
		UserRound,
		UserLock,
		Layers2,
		Search,
		Shapes,
		Equal,
		Flame,
		Film,
		Info
	} from '@lucide/svelte';
	import {
		defaultEmoteSearch,
		emoteSearchParams,
		searchProviders,
		supportsSearch
	} from '#lib/emotes/search.ts';
	import { formatProviders, providerName, providerLogo } from '#lib/providers/index.ts';
	import { collectionSchema, movingCard, cardImage } from '#lib/seo.ts';
	import { getEmoteByLink } from '#lib/emotes/getEmoteByLink.ts';
	import { describeError, debounce } from '#lib/utils/index.ts';
	import { isLink } from '#lib/channels/getChannelByLink.ts';
	import { pending } from '#lib/tools/pending.svelte.ts';
	import { tooltip } from '#lib/tools/tooltip.svelte.ts';
	import { recall, keep } from '#lib/tools/comeback.ts';
	import { withLateUses } from '#lib/utils/usage.ts';
	import { appear } from '#lib/tools/motion.ts';
	import { onMount, untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { _ } from 'svelte-i18n';

	import OptionDropdown from '#lib/components/OptionDropdown.svelte';
	import SearchError from '#lib/components/SearchError.svelte';
	import ImageGrid from '#lib/components/ImageGrid.svelte';
	import TextField from '#lib/components/TextField.svelte';
	import ErrorBanner from '#lib/components/Error.svelte';
	import Streamed from '#lib/components/Streamed.svelte';
	import Seo from '#lib/components/Seo.svelte';

	let { data } = $props();

	// svelte-ignore state_referenced_locally
	let options = $state<EmoteSearchOptions>({ ...data.options });
	// svelte-ignore state_referenced_locally
	let requested = emoteSearchParams(data.options).toString();

	const params = $derived(emoteSearchParams(data.options).toString());
	const customized = $derived(emoteSearchParams({ ...options, query: '' }).toString() !== '');
	const resolved = $derived(data.result instanceof Promise ? null : data.result);

	const title = $derived(
		`${$_('emote.search')}${data.options.query ? `: ${data.options.query}` : ''}`
	);

	const searchDescription = $derived(
		$_('emote.search_description', {
			values: { providers: formatProviders(page.data.locale, searchProviders) }
		})
	);

	const schema = $derived(
		resolved?.emotes.length
			? collectionSchema(resolved.emotes, {
					origin: page.data.origin,
					url: `${page.data.origin}/emote/search${params ? `?${params}` : ''}`,
					name: data.options.query ? title : $_('search.trending'),
					description: searchDescription,
					section: 'emote'
				})
			: null
	);

	const formatOptions = $derived<DropdownOption<EmoteFormat>[]>([
		{ value: 'all', label: $_('filters.all'), icon: Shapes },
		{ value: 'animated', label: $_('filters.animated'), icon: Film },
		{ value: 'static', label: $_('filters.static'), icon: ImageIcon }
	]);

	const sortOptions = $derived<DropdownOption<EmoteSort>[]>([
		{ value: 'relevance', label: $_('sort.relevance'), icon: ArrowUpDown },
		{ value: 'name-asc', label: $_('sort.name-asc'), icon: ArrowDownAZ },
		{ value: 'name-desc', label: $_('sort.name-desc'), icon: ArrowDownZA },
		{
			value: 'owner-asc',
			label: $_('sort.owner-asc'),
			icon: UserRound,
			detail: ArrowDownAZ
		},
		{
			value: 'owner-desc',
			label: $_('sort.owner-desc'),
			icon: UserRound,
			detail: ArrowDownZA
		},
		{ value: 'date-desc', label: $_('sort.date-desc'), icon: CalendarArrowDown },
		{ value: 'date-asc', label: $_('sort.date-asc'), icon: CalendarArrowUp }
	]);

	const toggles = [
		{ key: 'zeroWidth', label: 'common.zero_width', icon: Layers2 },
		{ key: 'personal', label: 'filters.personal', icon: UserLock },
		{ key: 'exact', label: 'filters.exact', icon: Equal }
	] as const;

	function navigate() {
		const next = emoteSearchParams(options).toString();
		if (next === requested) return;

		requested = next;
		goto(resolve(`/emote/search?${next}`), { replace: true, reset: false });
	}

	const submit = debounce(navigate, 700);

	function update(changes: Partial<EmoteSearchOptions>) {
		options = { ...options, ...changes };
		submit.cancel();
		navigate();
	}

	function handleInput(value: string) {
		const text = value.trim();
		const link = isLink(text);
		const emote = link ? getEmoteByLink(text) : null;

		if (emote) {
			submit.cancel();
			goto(resolve('/emote/[provider]/[...id]', { provider: emote.provider, id: emote.id }));
			return;
		}

		options.query = link ? text : value.replace(/\s+/g, '');
		submit();
	}

	function clearQuery() {
		update({ query: '' });
	}

	function toggleProvider(name: ProviderId) {
		const selected = options.providers.includes(name);
		if (selected && options.providers.length === 1) return;

		update({
			providers: selected
				? options.providers.filter((provider) => provider !== name)
				: searchProviders.filter((p) => p === name || options.providers.includes(p))
		});
	}

	function reset() {
		update({ ...defaultEmoteSearch, providers: [...searchProviders], query: options.query });
	}

	const providerList = (list: ProviderId[]): string =>
		list.map((name) => providerName(name)).join(', ');

	const keyOf = (emote: SearchEmote) => `${emote.provider}:${emote.id}`;

	// Uses that missed the server's deadline
	const late = pending<LateCounts>(() => data.usage, {});

	let first: SearchEmote[] = [];
	let more = $state.raw(recall<SearchEmote[]>('more') ?? []);
	let cursor = $state(recall<string | null>('cursor') ?? null);
	keep(() => ({ more, cursor }));
	let loading = $state(false);
	let stalled = $state(false);
	let failedMore = $state.raw<ProviderId[]>([]);
	let sentinel = $state<HTMLElement>();
	let generation = 0;
	let shownSearch = untrack(() => (more.length ? page.url.search : undefined));

	$effect(() => {
		const current = data.result;
		const search = page.url.search;

		// A refresh of the same search (e.g. a locale change) keeps the pages already loaded
		if (search !== shownSearch) {
			shownSearch = search;
			generation++;
			first = [];
			more = [];
			cursor = null;
			loading = false;
			stalled = false;
			failedMore = [];
		}

		const id = generation;
		let active = true;

		Promise.resolve(current)
			.then((result) => {
				if (!active || id !== generation) return;
				first = result.emotes;
				if (!more.length) cursor = result.next;
			})
			.catch(() => {});

		return () => {
			active = false;
		};
	});

	async function loadMore() {
		if (loading || !cursor) return;

		const id = generation;
		const query = emoteSearchParams(data.options);
		query.set('cursor', cursor);
		loading = true;

		try {
			const res = await fetch(`${resolve('/api/emote/search')}?${query}`);
			if (!res.ok) throw new Error(`Search page answered ${res.status}`);

			const next: EmoteSearchResult = await res.json();
			if (id !== generation) return;

			const known = new Set([...first, ...more].map(keyOf));
			const fresh = next.emotes.filter((emote) => !known.has(keyOf(emote)));

			more = [...more, ...fresh];
			cursor = next.next;
			failedMore = next.failed;
			stalled = !fresh.length && !!next.next;
		} catch {
			if (id === generation) stalled = true;
		} finally {
			if (id === generation) loading = false;
		}
	}

	$effect(() => {
		const element = sentinel;
		if (!element || !cursor || stalled) return;

		const observer = new IntersectionObserver(
			(entries) => entries.some((entry) => entry.isIntersecting) && loadMore(),
			{ rootMargin: '0px 0px 800px 0px' }
		);

		observer.observe(element);
		return () => observer.disconnect();
	});

	$effect(() => {
		if (params !== requested) {
			requested = params;
			options = { ...data.options };
		}
	});

	onMount(() => submit.cancel);
</script>

<Seo
	{title}
	path="/emote/search"
	pageType={data.options.query ? 'SearchResultsPage' : 'CollectionPage'}
	description={data.options.query
		? $_('seo.emoteResults', { values: { query: data.options.query } })
		: searchDescription}
	primaryImage={cardImage('emote-search')}
	movingImage={movingCard('emote-search')}
	breadcrumbs={[{ name: $_('navbar.emotes'), path: '/emote' }, { name: $_('emote.search') }]}
	noindex={!!params}
	{schema}
/>

<div class="container-general">
	<div
		class="bg-neutral border-base-content/10 mx-auto w-full max-w-7xl space-y-5 rounded-xl border p-4 shadow-xs sm:p-6"
	>
		<h1 class="text-3xl font-semibold tracking-tight sm:text-4xl">{$_('emote.search')}</h1>

		<form
			class="space-y-3"
			method="get"
			onsubmit={(event) => (event.preventDefault(), submit.flush())}
		>
			<div class="flex flex-col gap-2 lg:flex-row">
				<TextField
					class="bg-base-100 min-h-11 w-full sm:min-h-10 lg:flex-1"
					type="search"
					name="q"
					maxlength={100}
					icon={Search}
					label={$_('emote.search')}
					placeholder={$_('search.message')}
					clearLabel={$_('search.clear')}
					value={options.query}
					oninput={(event) => handleInput(event.currentTarget.value)}
					onclear={clearQuery}
				/>

				<div class="grid grid-cols-2 gap-2 lg:flex lg:shrink-0">
					<OptionDropdown
						class="lg:w-40"
						label={$_('filters.format')}
						value={options.format}
						options={formatOptions}
						onselect={(format) => update({ format })}
					/>
					<OptionDropdown
						class="lg:w-52"
						label={$_('sort.label')}
						value={options.sort}
						options={sortOptions}
						onselect={(sort) => update({ sort })}
					/>
				</div>
			</div>

			<div class="flex flex-wrap items-center gap-2">
				<div
					class="grid w-full auto-cols-fr grid-flow-col gap-2 sm:flex sm:w-auto"
					role="group"
					aria-label={$_('filters.providers')}
				>
					{#each searchProviders as name (name)}
						{const selected = $derived(options.providers.includes(name))}
						{const available = $derived(supportsSearch(name, options))}
						{const label = $derived(providerName(name))}
						<button
							type="button"
							class={[
								'btn btn-sm still:transition-none min-h-11 transition-[background-color,border-color,opacity,transform] duration-150 active:scale-[0.97] sm:min-h-8',
								selected
									? 'btn-secondary'
									: 'btn-soft hover:bg-secondary/15 hover:border-secondary/30',
								{ 'opacity-50': selected && !available }
							]}
							aria-pressed={selected}
							aria-label={label}
							{@attach tooltip(() =>
								selected && !available
									? {
											title: label,
											description: $_('search.skipped', {
												values: { providers: label }
											})
										}
									: null
							)}
							onclick={() => toggleProvider(name)}
						>
							<img
								src={providerLogo(name)}
								alt=""
								width="16"
								height="16"
								loading="lazy"
								decoding="async"
								class="h-4 w-4"
								draggable="false"
							/>
							<span class="hidden md:inline">{label}</span>
						</button>
					{/each}
				</div>

				<div class="divider divider-horizontal mx-0 hidden h-6 sm:flex"></div>

				<div class="flex flex-wrap gap-2" role="group" aria-label={$_('filters.label')}>
					{#each toggles as toggle (toggle.key)}
						{const active = $derived(options[toggle.key])}
						<button
							type="button"
							class="btn press btn-sm min-h-11 sm:min-h-8 {active
								? 'btn-primary'
								: 'btn-soft hover:bg-primary/15 hover:border-primary/30'}"
							aria-pressed={active}
							onclick={() => update({ [toggle.key]: !active })}
						>
							<toggle.icon class="h-4 w-4" aria-hidden="true" />
							{$_(toggle.label)}
						</button>
					{/each}
				</div>

				{#if customized}
					<button
						type="button"
						in:appear
						class="group press btn btn-ghost btn-sm min-h-11 sm:ml-auto sm:min-h-8"
						onclick={reset}
					>
						<RotateCcw
							class="still:transition-none h-4 w-4 transition-transform duration-200 group-hover:-rotate-45"
							aria-hidden="true"
						/>
						{$_('filters.reset')}
					</button>
				{/if}
			</div>
		</form>

		<Streamed value={data.result} key={page.url.search}>
			{#snippet pending()}
				<p class="sr-only" role="status" aria-live="polite">{$_('common.loading')}</p>
				{@render heading()}
				{@render results(true)}
			{/snippet}
			{#snippet ready(result)}
				{const total = $derived(result.emotes.length + more.length)}
				{@render heading(total)}

				<p class="sr-only" role="status" aria-live="polite">
					{$_('search.results', { values: { count: total } })}
				</p>

				{#if result.failed.length}
					{@render failure(result.failed)}
				{/if}
				{#if result.skipped.length}
					<div role="status" class="alert alert-info alert-soft text-sm">
						<Info class="h-5 w-5 shrink-0" aria-hidden="true" />
						<span>
							{$_('search.skipped', {
								values: { providers: providerList(result.skipped) }
							})}
						</span>
					</div>
				{/if}

				{#if result.emotes.length}
					{@render results(
						false,
						withLateUses([...result.emotes, ...more], late.value, keyOf, true)
					)}

					<div
						bind:this={sentinel}
						class="show-more flex min-h-10 flex-col items-center gap-3"
					>
						{#if loading}
							<span
								role="status"
								aria-label={$_('common.loading')}
								class="loading loading-dots loading-md text-secondary"
							></span>
						{:else if stalled}
							{#if failedMore.length}
								{@render failure(failedMore)}
							{/if}
							<button
								type="button"
								class="btn btn-sm btn-primary btn-soft"
								onclick={() => ((stalled = false), loadMore())}
							>
								{$_('search.load_more')}
							</button>
						{:else if !cursor && more.length}
							<span class="text-muted text-sm">{$_('search.end')}</span>
						{/if}
					</div>
				{:else}
					<SearchError search={data.options.query} onclear={clearQuery} />
				{/if}
			{/snippet}
			{#snippet failed(error)}
				<ErrorBanner error={describeError(error, $_)} heading="h2" />
			{/snippet}
		</Streamed>
	</div>
</div>

{#snippet heading(count?: number)}
	<h2 class="flex items-center gap-2 text-xl font-semibold tabular-nums sm:text-2xl">
		{#if data.options.query}
			{#if count === undefined}
				<span class="skeleton h-7 w-32" aria-hidden="true"></span>
			{:else}
				<span in:appear>{$_('search.results', { values: { count } })}</span>
			{/if}
		{:else}
			<Flame class="text-ink-peach h-5 w-5" aria-hidden="true" />
			{$_('search.trending')}
		{/if}
	</h2>
{/snippet}

{#snippet failure(providers: ProviderId[])}
	<div role="alert" class="alert alert-warning alert-soft w-full text-sm">
		<TriangleAlert class="h-5 w-5 shrink-0" aria-hidden="true" />
		<span>{$_('search.failed', { values: { providers: providerList(providers) } })}</span>
	</div>
{/snippet}

{#snippet results(isLoading: boolean, emotes: SearchEmote[] = [])}
	<div class="bg-base-100 rounded-lg p-4">
		<ImageGrid
			linkPrefix="emote"
			placeholderCount={36}
			items={emotes}
			logo={true}
			batch={0}
			{isLoading}
		/>
	</div>
{/snippet}
