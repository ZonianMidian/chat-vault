<script lang="ts">
	import { CHANNELS_PER_PAGE, type Channels, type Channel } from '#lib/types/common.ts';
	import { providerName, getProvider } from '#lib/providers/index.ts';
	import { recall, keep } from '#lib/tools/comeback.ts';
	import { onMount } from 'svelte';
	import { _ } from 'svelte-i18n';

	import TabContent from '#lib/components/TabContent.svelte';
	import Pagination from '#lib/components/Pagination.svelte';
	import ImageGrid from '#lib/components/ImageGrid.svelte';

	let {
		isActive,
		provider,
		id,
		initial,
		kind = 'badge'
	}: {
		isActive: boolean;
		provider: string;
		id: string;
		initial?: Channels;
		kind?: 'badge' | 'paint';
	} = $props();

	const upstream = $derived(getProvider(provider)?.emoteChannels);
	// Only emote channels stop early, user lists page through every owner
	const pageLimit = $derived((initial && upstream?.pageLimit) || Infinity);

	// svelte-ignore state_referenced_locally
	let channels = $state.raw<Channel[]>(initial?.list ?? []);
	// svelte-ignore state_referenced_locally
	let fetched = initial?.list.length ? 1 : 0;
	// svelte-ignore state_referenced_locally
	let received = initial?.list.length ?? 0;
	// svelte-ignore state_referenced_locally
	let exhausted = $state(!upstream || (initial?.list.length ?? 0) >= (initial?.total ?? 0));
	let userPages = $state<Record<number, Channels>>({});
	let usersTotal = $state(0);
	let waiting = $state(false);
	let failed = $state(false);
	let currentPage = $state(1);
	keep(() => ({ channelsPage: currentPage }));

	const userRequests: Record<number, Promise<boolean>> = {};
	let queue = Promise.resolve(true);

	// Channels the emote provider filters out are filled from its next page, so the total is exact once it runs out
	const total = $derived(
		initial
			? exhausted
				? channels.length
				: Math.max(initial.total, channels.length)
			: usersTotal
	);
	const maxPage = $derived(Math.min(pageLimit, Math.ceil(total / CHANNELS_PER_PAGE)));
	const pageChannels = $derived(
		initial
			? channels.slice((currentPage - 1) * CHANNELS_PER_PAGE, currentPage * CHANNELS_PER_PAGE)
			: (userPages[currentPage]?.list ?? [])
	);

	async function loadUpstream(): Promise<boolean> {
		const page = fetched + 1;
		let query = `provider=${provider}&id=${encodeURIComponent(id)}&page=${page}`;
		const cursor = channels.at(-1)?.posId;
		if (cursor) query += `&before=${encodeURIComponent(cursor)}`;

		try {
			const res = await fetch(`/api/emote/channels?${query}`);
			if (!res.ok) throw new Error(`Request failed: ${res.status}`);
			const result: Channels = await res.json();

			const known = new Set(channels.map((channel) => channel.id));
			channels = [...channels, ...result.list.filter((channel) => !known.has(channel.id))];
			fetched = page;
			received += result.list.length;
			// Page sizes differ between providers, so the end is where the count or the list runs out
			exhausted =
				!result.list.length || page >= pageLimit || received >= (initial?.total ?? 0);
			return true;
		} catch (err) {
			console.error('[Emote] Channels:', err);
			return false;
		}
	}

	/** Loads emote channels in order until `count` are known or the provider runs out */
	function fill(count: number): Promise<boolean> {
		queue = queue.then(async () => {
			while (channels.length < count && !exhausted) {
				if (!(await loadUpstream())) return false;
			}
			return true;
		});
		return queue;
	}

	function loadUsers(page: number): Promise<boolean> {
		userRequests[page] ??= (async () => {
			try {
				const query = `provider=${provider}&id=${encodeURIComponent(id)}&page=${page}`;
				const res = await fetch(`/api/${kind}/users?${query}`);
				if (!res.ok) throw new Error(`Request failed: ${res.status}`);

				const result: Channels = await res.json();
				userPages[page] = result;
				usersTotal = result.total;
				return true;
			} catch (err) {
				delete userRequests[page];
				console.error(`[${kind}] Users:`, err);
				return false;
			}
		})();
		return userRequests[page];
	}

	const load = (page: number) => (initial ? fill(page * CHANNELS_PER_PAGE) : loadUsers(page));

	/** The next page is always ready, and every second page starts on the two after it */
	function preload(page: number) {
		if (initial) void fill((page + (page % 2 ? 1 : 2)) * CHANNELS_PER_PAGE);
		else if (page < maxPage) void loadUsers(page + 1);
	}

	const ready = (page: number) =>
		initial ? exhausted || channels.length >= page * CHANNELS_PER_PAGE : !!userPages[page];

	async function open(page: number) {
		failed = false;
		if (!ready(page)) {
			waiting = true;
			const ok = await load(page);
			waiting = false;
			if (!ok) {
				failed = true;
				return;
			}
		}

		if (page > Math.max(maxPage, 1)) return;
		currentPage = page;
		preload(page);
	}

	// Stay on the current page if the next one fails
	function nextPage() {
		if (currentPage < maxPage && !waiting) void open(currentPage + 1);
	}

	function prevPage() {
		failed = false;
		if (currentPage > 1) currentPage--;
	}

	// Before the tab opens, so the first page is usually there when it does
	onMount(() => {
		if (!initial || initial.total > 0) void open(recall<number>('channelsPage') ?? 1);
	});
</script>

<TabContent {isActive}>
	<Pagination {currentPage} onPrevPage={prevPage} onNextPage={nextPage} {maxPage} />

	{#if failed}
		<p role="alert" class="text-ink-error mb-3 text-sm font-medium">
			{$_('search.failed', { values: { providers: providerName(provider) } })}
			{#if !initial && !userPages[1]}
				<button class="link" onclick={() => open(1)}>{$_('common.retry')}</button>
			{/if}
		</p>
	{/if}

	<div class={{ 'animate-tab-in': isActive }}>
		<ImageGrid
			items={pageChannels}
			providerKey="platform"
			linkPrefix="channel"
			nameKey="username"
			imageKey="avatar"
			idKey="username"
			isLoading={waiting}
		/>
	</div>
</TabContent>
