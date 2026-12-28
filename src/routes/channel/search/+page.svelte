<script lang="ts">
	import type {
		ChannelSearchOptions,
		ChannelSearchResult,
		ChannelSort
	} from '#lib/channels/search.ts';
	import type { DropdownOption } from '#lib/components/OptionDropdown.svelte';
	import type { ProviderId } from '#lib/providers/index.ts';
	import type { User } from '#lib/types/common.ts';

	import {
		TriangleAlert,
		ArrowDown01,
		ArrowDown10,
		ArrowDownAZ,
		ArrowDownZA,
		ArrowUpDown,
		RotateCcw,
		Search,
		Flame,
		Users
	} from '@lucide/svelte';
	import {
		defaultChannelSearch,
		channelSearchParams,
		channelPlatforms
	} from '#lib/channels/search.ts';
	import { formatProviders, providerName, providerLogo } from '#lib/providers/index.ts';
	import { getChannelInfo, isLink } from '#lib/channels/getChannelByLink.ts';
	import { describeError, debounce } from '#lib/utils/index.ts';
	import { recall, keep } from '#lib/tools/comeback.ts';
	import { appear } from '#lib/tools/motion.ts';
	import { onMount, untrack } from 'svelte';
	import { cardImage } from '#lib/seo.ts';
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
	let options = $state<ChannelSearchOptions>({ ...data.options });
	// svelte-ignore state_referenced_locally
	let requested = channelSearchParams(data.options).toString();

	const params = $derived(channelSearchParams(data.options).toString());
	const providers = $derived(formatProviders(page.data.locale, channelPlatforms));
	const resolved = $derived(data.result instanceof Promise ? null : data.result);
	const customized = $derived(channelSearchParams({ ...options, query: '' }).toString() !== '');

	const title = $derived(
		`${$_('channel.search')}${data.options.query ? `: ${data.options.query}` : ''}`
	);

	const sortOptions = $derived<DropdownOption<ChannelSort>[]>([
		{ value: 'relevance', label: $_('sort.relevance'), icon: ArrowUpDown },
		{ value: 'name-asc', label: $_('sort.name-asc'), icon: ArrowDownAZ },
		{ value: 'name-desc', label: $_('sort.name-desc'), icon: ArrowDownZA },
		{
			value: 'followers-desc',
			label: $_('sort.followers-desc'),
			icon: Users,
			detail: ArrowDown10
		},
		{
			value: 'followers-asc',
			label: $_('sort.followers-asc'),
			icon: Users,
			detail: ArrowDown01
		}
	]);

	const keyOf = (channel: User) => `${channel.platform}:${channel.id ?? channel.username}`;

	let first: User[] = [];
	let more = $state.raw(recall<User[]>('more') ?? []);
	let cursor = $state(recall<string | null>('cursor') ?? null);
	keep(() => ({ more, cursor }));
	let loading = $state(false);
	let stalled = $state(false);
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
		}

		const id = generation;
		let active = true;

		Promise.resolve(current)
			.then((result) => {
				if (!active || id !== generation) return;
				first = result.channels;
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
		const query = channelSearchParams(data.options);
		query.set('cursor', cursor);
		loading = true;

		try {
			const res = await fetch(`${resolve('/api/channel/search')}?${query}`);
			if (!res.ok) throw new Error(`Channel page answered ${res.status}`);

			const next: ChannelSearchResult = await res.json();
			if (id !== generation) return;

			const known = new Set([...first, ...more].map(keyOf));
			const fresh = next.channels.filter((channel) => !known.has(keyOf(channel)));

			more = [...more, ...fresh];
			cursor = next.next;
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

	function navigate() {
		const next = channelSearchParams(options).toString();
		if (next === requested) return;

		requested = next;
		goto(resolve(`/channel/search?${next}`), { replace: true, reset: false });
	}

	const submit = debounce(navigate, 600);

	function update(changes: Partial<ChannelSearchOptions>) {
		options = { ...options, ...changes };
		submit.cancel();
		navigate();
	}

	function cleanSearchText(text: string): string {
		return text.replace(/\s+/g, '').replace(/[^a-zA-Z0-9\-_.@]/g, '');
	}

	function handleInput(value: string) {
		const text = value.trim();
		const link = isLink(text);
		const channel = link ? getChannelInfo(text) : null;

		if (channel) {
			submit.cancel();
			goto(
				resolve('/channel/[provider]/[login]', {
					provider: channel.platform,
					login: channel.username
				})
			);
			return;
		}

		options.query = link ? text : cleanSearchText(value);
		submit();
	}

	function clearQuery() {
		update({ query: '' });
	}

	function togglePlatform(name: ProviderId) {
		const selected = options.platforms.includes(name);
		if (selected && options.platforms.length === 1) return;

		update({
			platforms: selected
				? options.platforms.filter((platform) => platform !== name)
				: channelPlatforms.filter((p) => p === name || options.platforms.includes(p))
		});
	}

	function reset() {
		update({ ...defaultChannelSearch, platforms: [...channelPlatforms], query: options.query });
	}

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
	path="/channel/search"
	pageType={data.options.query ? 'SearchResultsPage' : 'CollectionPage'}
	description={data.options.query
		? $_('seo.channelResults', { values: { query: data.options.query, providers } })
		: $_('landing.features.channels.description', { values: { providers } })}
	primaryImage={cardImage('channel-search')}
	breadcrumbs={[{ name: $_('navbar.channels') }]}
	noindex={!!params}
	channels={resolved?.channels.length ? resolved.channels : null}
/>

<div class="container-general">
	<div
		class="bg-neutral border-base-content/10 mx-auto w-full max-w-7xl space-y-5 rounded-xl border p-4 shadow-xs sm:p-6"
	>
		<h1 class="text-3xl font-semibold tracking-tight sm:text-4xl">{$_('channel.search')}</h1>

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
					icon={Search}
					label={$_('channel.search')}
					placeholder={$_('search.message')}
					clearLabel={$_('search.clear')}
					value={options.query}
					oninput={(event) => handleInput(event.currentTarget.value)}
					onclear={clearQuery}
				/>

				<OptionDropdown
					class="lg:w-56"
					label={$_('sort.label')}
					value={options.sort}
					options={sortOptions}
					onselect={(sort) => update({ sort })}
				/>
			</div>

			<div class="flex flex-wrap items-center gap-2">
				<div
					class="grid w-full grid-cols-3 gap-2 sm:flex sm:w-auto"
					role="group"
					aria-label={$_('filters.platforms')}
				>
					{#each channelPlatforms as name (name)}
						{const selected = $derived(options.platforms.includes(name))}
						<button
							type="button"
							class="btn press btn-sm min-h-11 sm:min-h-8 {selected
								? 'btn-secondary'
								: 'btn-soft hover:bg-secondary/15 hover:border-secondary/30'}"
							aria-pressed={selected}
							onclick={() => togglePlatform(name)}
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
							{providerName(name)}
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
				{@render section(true)}
			{/snippet}
			{#snippet ready(result)}
				{const total = $derived(result.channels.length + more.length)}

				<p class="sr-only" role="status" aria-live="polite">
					{$_('search.results', { values: { count: total } })}
				</p>

				{#if result.failed.length}
					<div role="alert" class="alert alert-warning alert-soft text-sm">
						<TriangleAlert class="h-5 w-5 shrink-0" aria-hidden="true" />
						<span>
							{$_('search.failed', {
								values: {
									providers: result.failed.map((p) => providerName(p)).join(', ')
								}
							})}
						</span>
					</div>
				{/if}

				{#if result.channels.length}
					{@render section(false, [...result.channels, ...more])}

					{#if !data.options.query}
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
					{/if}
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

{#snippet section(isLoading: boolean, channels: User[] = [])}
	<section class="space-y-3">
		{#if !data.options.query}
			<h2 class="flex items-center gap-2 text-xl font-semibold sm:text-2xl">
				<Flame class="text-ink-peach h-5 w-5" aria-hidden="true" />
				{$_('search.trending')}
			</h2>
		{/if}

		<div class="bg-base-100 rounded-lg p-4">
			<ImageGrid
				providerKey="platform"
				linkPrefix="channel"
				nameKey="username"
				imageKey="avatar"
				idKey="username"
				placeholderCount={36}
				items={channels}
				logo={true}
				batch={0}
				{isLoading}
			/>
		</div>
	</section>
{/snippet}
