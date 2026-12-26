<script module lang="ts">
	/** Tiles shown in the lists of the pages left behind, to restore the scroll on return */
	const expanded: Record<string, number> = {};
</script>

<script lang="ts">
	import type { TooltipContent, TooltipPart, CountKind } from '#lib/tools/tooltip.svelte.ts';
	import type { Channel, Variant, Badges, Emotes, User } from '#lib/types/common.ts';

	import { providerName, providerLogo } from '#lib/providers/index.ts';
	import { getPreferences } from '#lib/tools/preferences.svelte.ts';
	import { channelLogin, getCheerName } from '#lib/utils/index.ts';
	import { Shredder, Layers2, EyeOff } from '@lucide/svelte';
	import { tooltip } from '#lib/tools/tooltip.svelte.ts';
	import { appear, glide } from '#lib/tools/motion.ts';
	import { beforeNavigate } from '$app/navigation';
	import { date, _ } from 'svelte-i18n';
	import { resolve } from '$app/paths';
	import { browser } from '$app/env';
	import { page } from '$app/state';

	import MediaImage from '#lib/components/MediaImage.svelte';
	import UsageCount from '#lib/components/UsageCount.svelte';
	import ShowMore from '#lib/components/ShowMore.svelte';
	import Marquee from '#lib/components/Marquee.svelte';

	type Item = Channel | Emotes | Badges | Variant | User;

	const {
		items = [],
		versionKey = null,
		linkPrefix = null,
		providerKey = 'provider',
		placeholderCount = 18,
		imageKey = 'image',
		isLoading = false,
		nameKey = 'name',
		logo = false,
		idKey = 'id',
		batch = 63
	}: {
		items?: Item[];
		versionKey?: null | string;
		linkPrefix?: 'emote' | 'badge' | 'channel' | null;
		providerKey?: string;
		placeholderCount?: number;
		imageKey?: string;
		isLoading?: boolean;
		nameKey?: string;
		logo?: boolean;
		idKey?: string;
		/** Tiles per batch, 0 renders all at once */
		batch?: number;
	} = $props();

	const preferences = getPreferences();

	const memory = $derived(
		browser && items.length > batch
			? `${page.url.pathname}|${items.length}|${items[0] ? itemKey(items[0]) : ''}`
			: null
	);

	let limit = $derived(batch > 0 ? Math.max(batch, (memory && expanded[memory]) || 0) : Infinity);

	const shown = $derived(items.length > limit ? items.slice(0, limit) : items);

	let grid = $state<HTMLElement>();
	$effect.pre(() => {
		void shown;
		if (grid) glide(grid);
	});

	const keys = $derived.by(() => {
		const seen: Record<string, true> = Object.create(null);

		return shown.map((item, index) => {
			const base = itemKey(item);
			const key = seen[base] ? `${base}#${index}` : base;
			seen[key] = true;
			return key;
		});
	});

	// Only for coming back to the page: a new search or filter starts from the first batch
	beforeNavigate(() => {
		if (memory) expanded[memory] = limit;
	});
	$effect(() => {
		if (memory) delete expanded[memory];
	});

	const showLogo = $derived(logo && preferences.logos);

	function itemKey(item: Item): string {
		return [providerKey, idKey, versionKey]
			.map((key) => (key ? field(item, key) : ''))
			.join(':');
	}

	function showMore() {
		limit += batch;
	}

	function field(item: Item, key: string): string {
		const value = (item as unknown as Record<string, unknown>)[key];
		return typeof value === 'string' || typeof value === 'number' ? String(value) : '';
	}

	function extra<K extends keyof Emotes>(item: Item, key: K): Emotes[K] | undefined {
		return key in item ? (item as Emotes)[key] : undefined;
	}

	function getHref(item: Item): ReturnType<typeof resolve> {
		if (linkPrefix === 'channel' && 'platform' in item) {
			const login = channelLogin(item);

			return login
				? resolve('/channel/[provider]/[login]', {
						provider: item.platform,
						login
					})
				: resolve('/channel/search');
		}

		const versionValue = versionKey ? field(item, versionKey) : '';
		const version = versionValue ? `/${versionValue}` : '';
		const provider = field(item, providerKey);
		const id = `${field(item, idKey)}${version}`;

		return linkPrefix === 'badge'
			? resolve('/badge/[provider]/[...id]', { provider, id })
			: resolve('/emote/[provider]/[...id]', { provider, id });
	}

	function getTitle(item: Item): string {
		const name = field(item, nameKey);

		if (linkPrefix === 'badge') {
			if ('label' in item && item.label) return item.label;
			if (item.id === 'subscriber') return $_('channel.subscriber');
			if (item.id === 'bits') return getCheerName(name);
		}

		return name;
	}

	function getOwner(item: Item): string | undefined {
		return linkPrefix === 'emote' && 'owner' in item && item.owner ? item.owner : undefined;
	}

	function getValue(item: Item): string | undefined {
		return 'value' in item && item.value && linkPrefix ? item.value : undefined;
	}

	function getDate(
		item: Item,
		key: 'createdAt' | 'deletedAt',
		label: string
	): string | undefined {
		const value = extra(item, key);
		const time = value ? new Date(value) : null;
		if (!time || Number.isNaN(time.getTime())) return undefined;

		return `${$_(label)} ${$date(time, { format: 'medium' })}`;
	}

	// One counter per item: uses win over channel counts
	function getCounts(item: Item): { kind: CountKind; count: number }[] {
		const uses = extra(item, 'uses');
		if (typeof uses === 'number') {
			return [{ kind: linkPrefix === 'badge' ? 'users' : 'uses', count: uses }];
		}

		const channels = extra(item, 'channelCount');
		return typeof channels === 'number' ? [{ kind: 'channels', count: channels }] : [];
	}

	const isHidden = (item: Item): boolean => preferences.blur && extra(item, 'approved') === false;

	function getTooltip(item: Item): TooltipContent {
		const title = getTitle(item);
		const provider = field(item, providerKey);
		const description = extra(item, 'description');

		const owner = getOwner(item);
		const value = getValue(item);
		const subtitleParts: TooltipPart[] = [];
		if (owner) subtitleParts.push({ text: owner, tone: 'info' });
		if (value) subtitleParts.push({ text: value, tone: 'value' });

		const created = getDate(item, 'createdAt', 'common.info.created');
		const removed = extra(item, 'deleted')
			? (getDate(item, 'deletedAt', 'common.info.removed') ?? $_('emote.info.status.deleted'))
			: undefined;
		const noteParts: TooltipPart[] = [];
		if (extra(item, 'zero_width')) {
			noteParts.push({ text: $_('common.zero_width') });
		}
		if (extra(item, 'approved') === false) {
			noteParts.push({ text: $_('filters.unapproved'), tone: 'error' });
		}
		if (created) noteParts.push({ text: created });
		if (removed) noteParts.push({ text: removed, tone: 'error' });

		return {
			title,
			subtitleParts: subtitleParts.length ? subtitleParts : undefined,
			description:
				description && description.trim() && description !== title
					? description
					: undefined,
			image: isHidden(item) ? undefined : field(item, imageKey) || undefined,
			color: 'color' in item ? item.color : undefined,
			fallback: linkPrefix === 'channel' ? 'avatar' : 'image',
			counts: getCounts(item),
			noteParts: noteParts.length ? noteParts : undefined,
			provider: provider ? providerName(provider) : undefined
		};
	}
</script>

{#snippet content(item: Item)}
	{const provider = $derived(field(item, providerKey))}
	{const owner = $derived(getOwner(item))}
	{const value = $derived(getValue(item))}
	{const counts = $derived(preferences.counts ? getCounts(item) : [])}
	{const color = $derived('color' in item ? item.color : undefined)}

	<div class="absolute top-2 right-2 z-10 flex flex-col items-center gap-0.5">
		{#if showLogo && provider}
			<img
				src={providerLogo(provider)}
				width="20"
				height="20"
				loading="lazy"
				decoding="async"
				class="h-5 w-5 p-0.5"
				draggable="false"
				alt=""
			/>
		{/if}
		{#if extra(item, 'zero_width')}
			<span class="text-overlay">
				<Layers2 class="h-5 w-5 p-0.5" aria-hidden="true" />
				<span class="sr-only">{$_('common.zero_width')}</span>
			</span>
		{/if}
		{#if extra(item, 'deleted')}
			<span class="text-ink-error">
				<Shredder class="h-5 w-5 p-0.5" aria-hidden="true" />
				<span class="sr-only">{$_('emote.info.status.deleted')}</span>
			</span>
		{/if}
		{#if extra(item, 'approved') === false}
			<span class="text-ink-error">
				<EyeOff class="h-5 w-5 p-0.5" aria-hidden="true" />
				<span class="sr-only">{$_('filters.unapproved')}</span>
			</span>
		{/if}
	</div>

	<MediaImage
		src={field(item, imageKey)}
		{color}
		alt=""
		width={64}
		height={64}
		fallback={linkPrefix === 'channel' ? 'avatar' : 'image'}
		imgClass={isHidden(item) ? 'blur-md' : ''}
		class="size-16 rounded-xs"
	/>

	<Marquee text={getTitle(item)} class="mt-1 text-center text-sm font-medium" />

	{#if owner}
		<Marquee text={owner} class="text-ink-info text-center text-xs" />
	{/if}
	{#if value}
		<Marquee text={value} class="text-ink-primary text-center text-xs" />
	{/if}

	{#if counts.length}
		<span in:appear class="mt-1 flex flex-wrap justify-center gap-1">
			{#each counts as { kind, count } (kind)}
				<UsageCount {count} {kind} compact />
			{/each}
		</span>
	{/if}
{/snippet}

<div bind:this={grid} class="grid grid-cols-3 gap-4 sm:grid-cols-5 lg:grid-cols-7 xl:grid-cols-9">
	{#if isLoading}
		{#each Array.from({ length: placeholderCount }, (_, i) => i) as index (index)}
			<div class="bg-base-200 flex flex-col items-center rounded-lg px-2 py-5">
				<div class="skeleton size-16 rounded-xs"></div>
				<div class="skeleton mt-2 h-4 w-16"></div>
			</div>
		{/each}
	{:else}
		{#each shown as item, index (keys[index])}
			<div class="grid-tile stagger min-w-0" style:--i={batch > 0 ? index % batch : index}>
				{#if linkPrefix}
					<a
						href={getHref(item)}
						{@attach tooltip(() => getTooltip(item))}
						class="press bg-base-300 hover:bg-base-content/10 relative flex h-full w-full min-w-0 flex-col items-center rounded-lg px-2 py-5"
					>
						{@render content(item)}
					</a>
				{:else}
					<div
						data-marquee-host
						{@attach tooltip(() => getTooltip(item))}
						class="bg-base-300 relative flex h-full w-full min-w-0 flex-col items-center rounded-lg px-2 py-5"
					>
						{@render content(item)}
					</div>
				{/if}
			</div>
		{/each}
	{/if}
</div>

{#if !isLoading}
	<ShowMore remaining={Math.max(0, items.length - limit)} onmore={showMore} />
{/if}
