<script module lang="ts">
	import { SvelteSet } from 'svelte/reactivity';

	const broken = new SvelteSet<string>();
</script>

<script lang="ts">
	import { displayImage, prefersCdn, cdnImage } from '#lib/utils/images.ts';
	import { UserRound, ImageOff } from '@lucide/svelte';

	let {
		src,
		color,
		alt = '',
		width = undefined,
		height = undefined,
		fallback = 'image',
		fit = 'contain',
		loading = 'lazy',
		proxy = true,
		cdn = false,
		class: className = '',
		imgClass = '',
		fallbackClass = '',
		onload = undefined,
		onerror = undefined
	}: {
		src?: string | null;
		color?: string;
		alt?: string;
		width?: number;
		height?: number;
		fallback?: 'image' | 'avatar';
		fit?: 'contain' | 'cover';
		loading?: 'lazy' | 'eager';
		proxy?: boolean;
		/** Try the wsrv.nl cache first, then the original URL (always on for slow CDNs like 7TV) */
		cdn?: boolean;
		class?: string;
		imgClass?: string;
		fallbackClass?: string;
		onload?: () => void;
		onerror?: () => void;
	} = $props();

	const direct = $derived(src ? (proxy ? displayImage(src) : src) : '');
	const cached = $derived(src && (cdn || prefersCdn(src)) ? cdnImage(src) : '');
	const shown = $derived(cached && !broken.has(cached) ? cached : direct);

	let element = $state<HTMLImageElement>();
	let loaded = $state<string>();

	$effect(() => {
		const url = shown;
		if (!url) return;

		if (element?.complete && element.naturalWidth > 0) {
			loaded = url;
			onload?.();
		} else if (element?.complete) {
			element.src = url;
		}
	});
</script>

<span
	class="relative inline-flex shrink-0 items-center justify-center overflow-hidden {className}"
	class:bg-base-200={fallback === 'avatar' && (!shown || broken.has(shown))}
>
	{#if !shown || broken.has(shown)}
		{#if fallback === 'avatar'}
			<UserRound class="size-3/5 opacity-50 {fallbackClass}" aria-hidden="true" />
		{:else}
			<ImageOff class="size-3/4 opacity-50 {fallbackClass}" aria-hidden="true" />
		{/if}
	{:else}
		{#if loaded !== shown}
			<span class="skeleton absolute inset-0 rounded-[inherit]" aria-hidden="true"></span>
		{/if}

		<img
			bind:this={element}
			src={shown}
			{alt}
			{width}
			{height}
			{loading}
			decoding="async"
			draggable="false"
			style:background-color={color}
			class="still:transition-none relative size-full transition-opacity duration-200 {color
				? 'rounded-[12%] inset-ring inset-ring-black/15'
				: 'rounded-[inherit]'} {fit === 'cover'
				? 'object-cover'
				: 'object-contain'} {imgClass}"
			class:opacity-0={loaded !== shown}
			onload={(e) => {
				loaded = e.currentTarget.getAttribute('src') ?? undefined;
				onload?.();
			}}
			onerror={(e) => {
				broken.add(e.currentTarget.getAttribute('src') ?? shown);
				onerror?.();
			}}
		/>
	{/if}
</span>
