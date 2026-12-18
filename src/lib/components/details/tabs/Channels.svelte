<script lang="ts">
	import type { Channels, Channel } from '#lib/types/common.ts';

	import { providerName, getProvider } from '#lib/providers/index.ts';
	import { onMount } from 'svelte';
	import { _ } from 'svelte-i18n';

	import TabContent from '#lib/components/TabContent.svelte';
	import Pagination from '#lib/components/Pagination.svelte';
	import ImageGrid from '#lib/components/ImageGrid.svelte';

	let {
		isActive,
		provider,
		emoteId,
		initial
	}: {
		isActive: boolean;
		provider: string;
		emoteId: string;
		initial: Channels;
	} = $props();

	const itemsPerPage = 18;
	const pageLimit = $derived(getProvider(provider)?.emoteChannels?.pageLimit ?? Infinity);

	// svelte-ignore state_referenced_locally
	let channels = $state.raw<Channel[]>(initial.list);
	let isLoading = $state(false);
	let currentPage = $state(1);

	const requestedPages: Record<number, boolean> = {};

	const maxPage = $derived(Math.min(pageLimit, Math.ceil(initial.total / itemsPerPage)));
	const pageChannels = $derived(
		channels.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage)
	);

	let failed = $state(false);

	async function loadPage(page: number): Promise<boolean> {
		if (requestedPages[page]) return true;

		requestedPages[page] = true;
		isLoading = true;
		failed = false;

		try {
			let query = `provider=${provider}&id=${encodeURIComponent(emoteId)}&page=${page}`;

			const cursor = channels.at(-1)?.posId;
			if (cursor) query += `&before=${encodeURIComponent(cursor)}`;

			const res = await fetch(`/api/emote/channels?${query}`);
			if (!res.ok) throw new Error(`Request failed: ${res.status}`);

			const { list }: Channels = await res.json();
			const known = new Set(channels.map((channel) => channel.id));

			channels = [...channels, ...list.filter((channel) => !known.has(channel.id))];
			return true;
		} catch (err) {
			requestedPages[page] = false;
			failed = true;
			console.error('[Emote] Channels:', err);
			return false;
		} finally {
			isLoading = false;
		}
	}

	// Stay on the current page if the next one fails
	async function nextPage() {
		if (currentPage >= maxPage || isLoading) return;

		const target = currentPage + 1;
		const needed = Math.min(target * itemsPerPage, initial.total);

		if (channels.length < needed && !(await loadPage(target))) return;
		currentPage = target;
	}

	function prevPage() {
		failed = false;
		if (currentPage > 1) currentPage--;
	}

	onMount(() => {
		if (initial.total > 0 && channels.length === 0) {
			void loadPage(1);
		}
	});
</script>

<TabContent {isActive}>
	<Pagination {currentPage} onPrevPage={prevPage} onNextPage={nextPage} {maxPage} />

	{#if failed}
		<p role="alert" class="text-ink-error mb-3 text-sm font-medium">
			{$_('search.failed', { values: { providers: providerName(provider) } })}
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
