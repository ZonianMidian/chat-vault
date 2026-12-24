<script lang="ts">
	import type { Sizes } from '#lib/types/common.ts';

	import {
		formatFileSize,
		getImageInfo,
		displayImage,
		prefersCdn,
		cdnImage
	} from '#lib/utils/index.ts';
	import { appear } from '#lib/tools/motion.ts';
	import { _ } from 'svelte-i18n';

	import MediaImage from '#lib/components/MediaImage.svelte';

	let {
		image,
		color,
		name,
		fallbackSize,
		keepSize = false,
		unreadable = false,
		dark = null,
		blurred = false,
		bytes = null,
		bytesLoading = false
	}: {
		image: string;
		color?: string;
		name: string;
		fallbackSize: { width: number; height: number };
		keepSize?: boolean;
		/** The host sends no CORS headers, so the browser can show the file but not read it */
		unreadable?: boolean;
		dark?: boolean | null;
		/** Stays blurred until hovered or focused */
		blurred?: boolean;
		/** File size from the server, `null` to measure it here */
		bytes?: number | null;
		bytesLoading?: boolean;
	} = $props();

	let info = $state<Sizes | null>(null);
	let natural = $state<{ width: number; height: number } | null>(null);
	let loaded = $state(false);
	let directFailed = $state(false);
	let blobFailed = $state(false);

	const blob = $derived(info?.objectUrl.startsWith('blob:') ? info.objectUrl : null);
	const waitingFallback = $derived(directFailed && info === null);
	const failed = $derived(blobFailed || (directFailed && info !== null && !blob));

	// Slow CDNs load through wsrv.nl (the original stays the link and the source of the file size)
	const shown = $derived(prefersCdn(image) ? cdnImage(image) : displayImage(image));
	const source = $derived(directFailed && blob ? blob : shown);

	function handleError() {
		if (source === shown) directFailed = true;
		else blobFailed = true;
	}

	// The size waits for its source, so it never flashes "unknown" before it arrives
	const size = $derived(bytes ? formatFileSize(bytes) : info?.size);
	const proxied = $derived(displayImage(image) !== image);
	const measure = $derived(!unreadable || (proxied && !bytesLoading && !bytes) || directFailed);
	const sizing = $derived(bytesLoading || (measure && info === null && !failed));

	// Without its own dimensions an SVG reports the browser's default size
	const vector = $derived(/\.svg(?:[?#]|$)/i.test(image));
	const shownSize = $derived(keepSize || vector ? fallbackSize : (natural ?? fallbackSize));
	const width = $derived(shownSize.width);
	const height = $derived(shownSize.height);

	$effect(() => {
		const url = image;
		info = null;
		if (!measure) return;
		let objectUrl: string | null = null;
		let active = true;

		const release = (target: string | null) => {
			if (target?.startsWith('blob:')) URL.revokeObjectURL(target);
		};

		getImageInfo(url).then((result) => {
			if (!active) return release(result.objectUrl);

			objectUrl = result.objectUrl;
			info = result;
		});

		return () => {
			active = false;
			release(objectUrl);
		};
	});
</script>

<div class="flex h-auto flex-col items-center justify-center gap-1">
	<div style="width: {width}px; height: {height}px;" class="flex items-center justify-center">
		<a
			href={image}
			target="_blank"
			rel="external noopener noreferrer"
			class="group still:transition-none relative flex h-full w-full items-center justify-center transition-[opacity,transform] duration-150 hover:opacity-90 active:scale-[0.98]"
			aria-label={`${name} (${width} × ${height})`}
		>
			{#if waitingFallback}
				<span class="skeleton size-full rounded-none" aria-hidden="true"></span>
			{:else}
				<MediaImage
					src={failed ? null : source}
					{color}
					proxy={false}
					alt={name}
					{width}
					{height}
					loading="eager"
					class="size-full {dark === false ? 'shadow' : ''}"
					imgClass={blurred
						? 'blur-md group-hover:blur-none group-focus-visible:blur-none'
						: ''}
					fallbackClass={dark === true
						? 'text-[#eff1f5]'
						: dark === false
							? 'text-[#4c4f69]'
							: 'text-base-content'}
					onload={({ naturalWidth, naturalHeight }) => {
						natural = { width: naturalWidth, height: naturalHeight };
						loaded = true;
					}}
					onerror={handleError}
				/>
			{/if}
		</a>
	</div>
	<div class="space-y-0.5 text-center leading-tight font-medium tabular-nums">
		<div
			class={[
				'text-sm',
				{
					'text-base-content': dark === null,
					'text-[#4c4f69]': dark === false,
					'text-[#cdd6f4]': dark === true
				}
			]}
		>
			{width} × {height}
		</div>
		{#if (!loaded && !failed) || sizing}
			<div class="skeleton mx-auto mt-0.5 h-3 w-9"></div>
		{:else}
			<div
				in:appear
				class={[
					'text-xs',
					{
						'text-muted': dark === null,
						'text-[#5c5f77]': dark === false,
						'text-[#a6adc8]': dark === true
					}
				]}
			>
				{size ?? $_('common.unknown')}
			</div>
		{/if}
	</div>
</div>
