<script lang="ts">
	import { CHANNELS_PER_PAGE, type Channels, type Channel } from '#lib/types/common.ts';
	import { providerName, getProvider } from '#lib/providers/index.ts';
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

	const pageLimit = $derived(
		initial ? (getProvider(provider)?.emoteChannels?.pageLimit ?? Infinity) : Infinity
	);

	// svelte-ignore state_referenced_locally
	let channels = $state.raw<Channel[]>(initial?.list ?? []);
	let userPages = $state<Record<number, Channels>>({});
	let isLoading = $state(false);
	let currentPage = $state(1);

	const requestedPages: Record<number, boolean> = {};

	const total = $derived(initial?.total ?? userPages[1]?.total ?? 0);
	const maxPage = $derived(Math.min(pageLimit, Math.ceil(total / CHANNELS_PER_PAGE)));
	const pageChannels = $derived(
		initial
			? channels.slice((currentPage - 1) * CHANNELS_PER_PAGE, currentPage * CHANNELS_PER_PAGE)
			: (userPages[currentPage]?.list ?? [])
	);

	let failed = $state(false);

	async function loadPage(page: number): Promise<boolean> {
		if (requestedPages[page]) return true;

		requestedPages[page] = true;
		isLoading = true;
		failed = false;

		try {
			let query = `provider=${provider}&id=${encodeURIComponent(id)}&page=${page}`;

			const cursor = channels.at(-1)?.posId;
			if (cursor) query += `&before=${encodeURIComponent(cursor)}`;

			const path = initial ? 'emote/channels' : `${kind}/users`;
			const res = await fetch(`/api/${path}?${query}`);
			if (!res.ok) throw new Error(`Request failed: ${res.status}`);

			const result: Channels = await res.json();
			if (!initial) {
				userPages[page] = result;
				return true;
			}
			const known = new Set(channels.map((channel) => channel.id));

			channels = [...channels, ...result.list.filter((channel) => !known.has(channel.id))];
			return true;
		} catch (err) {
			requestedPages[page] = false;
			failed = true;
			console.error(initial ? '[Emote] Channels:' : `[${kind}] Users:`, err);
			return false;
		} finally {
			isLoading = false;
		}
	}

	// Stay on the current page if the next one fails
	async function nextPage() {
		if (currentPage >= maxPage || isLoading) return;

		const target = currentPage + 1;
		const needed = Math.min(target * CHANNELS_PER_PAGE, total);

		if (channels.length < needed && !(await loadPage(target))) return;
		currentPage = target;
	}

	function prevPage() {
		failed = false;
		if (currentPage > 1) currentPage--;
	}

	onMount(() => {
		if (initial && initial.total > 0 && channels.length === 0) {
			void loadPage(1);
		}
	});

	$effect(() => {
		if (!initial && isActive && !userPages[1]) void loadPage(1);
	});
</script>

<TabContent {isActive}>
	<Pagination {currentPage} onPrevPage={prevPage} onNextPage={nextPage} {maxPage} />

	{#if failed}
		<p role="alert" class="text-ink-error mb-3 text-sm font-medium">
			{$_('search.failed', { values: { providers: providerName(provider) } })}
			{#if !initial && !userPages[1]}
				<button class="link" onclick={() => loadPage(1)}>{$_('common.retry')}</button>
			{/if}
		</p>
	{/if}

	<div class:animate-tab-in={isActive}>
		<ImageGrid
			items={pageChannels}
			providerKey="platform"
			linkPrefix="channel"
			nameKey="username"
			imageKey="avatar"
			idKey="username"
			{isLoading}
		/>
	</div>
</TabContent>
