<script module lang="ts">
	/** Bytes of each image, read by the server when the CDN hides them, `null` to measure here */
	export type FileSizes = (number | null)[] | null;
</script>

<script lang="ts">
	import { Layers2, EyeOff, Globe, Moon, Sun } from '@lucide/svelte';
	import { getPreferences } from '#lib/tools/preferences.svelte.ts';
	import { getImageSizes, imageRules } from '#lib/utils/images.ts';
	import { pending } from '#lib/tools/pending.svelte.ts';
	import { tooltip } from '#lib/tools/tooltip.svelte.ts';
	import { isDarkMode } from '#lib/tools/theme.ts';
	import { onMount } from 'svelte';
	import { _ } from 'svelte-i18n';

	import ImagePreview from '#lib/components/details/ImagePreview.svelte';

	let {
		type,
		provider,
		images = [],
		color,
		name = '',
		zero_width = false,
		global = false,
		unapproved = false,
		isLoading = false,
		fileSizes = null
	}: {
		type: 'emote' | 'badge';
		provider: string;
		images?: string[];
		color?: string;
		name?: string;
		zero_width?: boolean;
		global?: boolean;
		unapproved?: boolean;
		isLoading?: boolean;
		fileSizes?: Promise<FileSizes> | FileSizes;
	} = $props();

	const preferences = getPreferences();

	const rules = $derived(imageRules(provider));

	const sizes = $derived(getImageSizes(type, provider));

	const files = pending<FileSizes>(() => fileSizes, null);
	const proxied = $derived(!!rules.noCors?.includes(type));

	let darkBackground = $state<boolean | null>(null);

	onMount(() =>
		isDarkMode.subscribe((value) => {
			darkBackground = value;
		})
	);
</script>

<div
	class="still:transition-none border-base-content/10 relative flex min-h-50 justify-center rounded-lg border p-4 transition-colors duration-200"
	class:bg-[#eff1f5]={darkBackground === false}
	class:bg-[#0c0c16]={darkBackground === true}
	class:bg-(--color-solid)={darkBackground === null}
>
	<div class="absolute top-2 left-2">
		{#if isLoading}
			<div class="skeleton h-6 w-6 rounded-full"></div>
		{:else}
			<div class="flex items-center gap-1">
				{#if global}
					<span
						role="img"
						aria-label={$_('global.label')}
						class="inline-flex h-6 w-6 items-center justify-center"
						class:text-accent={darkBackground === null}
						class:text-[#1e66f5]={darkBackground === false}
						class:text-[#89b4fa]={darkBackground === true}
						{@attach tooltip(() => ({ title: $_('global.label') }))}
					>
						<Globe class="h-5 w-5" aria-hidden="true" />
					</span>
				{/if}
				{#if zero_width}
					<span
						role="img"
						aria-label={$_('common.zero_width')}
						class="inline-flex h-6 w-6 items-center justify-center"
						class:text-overlay={darkBackground === null}
						class:text-[#8839ef]={darkBackground === false}
						class:text-[#f5c2e7]={darkBackground === true}
						{@attach tooltip(() => ({ title: $_('common.zero_width') }))}
					>
						<Layers2 class="h-5 w-5" aria-hidden="true" />
					</span>
				{/if}
				{#if unapproved}
					<span
						role="img"
						aria-label={$_('filters.unapproved')}
						class="inline-flex h-6 w-6 items-center justify-center"
						class:text-ink-error={darkBackground === null}
						class:text-[#d20f39]={darkBackground === false}
						class:text-[#f38ba8]={darkBackground === true}
						{@attach tooltip(() => ({ title: $_('filters.unapproved') }))}
					>
						<EyeOff class="h-5 w-5" aria-hidden="true" />
					</span>
				{/if}
			</div>
		{/if}
	</div>
	<div class="absolute top-2 right-2">
		{#if isLoading || darkBackground === null}
			<div class="skeleton h-9 w-9 rounded-full"></div>
		{:else}
			<button
				type="button"
				class="still:transition-none hover:bg-base-content/10 flex size-11 cursor-pointer items-center justify-center rounded-full opacity-75 transition-[background-color,opacity,transform] duration-150 hover:opacity-100 focus-visible:opacity-100 active:scale-[0.97] sm:size-9"
				class:text-[#5c5f77]={!darkBackground}
				class:text-[#a6adc8]={darkBackground}
				aria-label={$_('common.toggle_background')}
				aria-pressed={darkBackground}
				{@attach tooltip(() => ({ title: $_('common.toggle_background') }))}
				onclick={() => (darkBackground = !darkBackground)}
			>
				{#key darkBackground}
					<span class="animate-icon-pop inline-flex">
						{#if darkBackground}
							<Moon class="h-5 w-5" aria-hidden="true" />
						{:else}
							<Sun class="h-5 w-5" aria-hidden="true" />
						{/if}
					</span>
				{/key}
			</button>
		{/if}
	</div>
	<div class="flex flex-wrap content-center items-baseline justify-center gap-x-10 gap-y-5 py-6">
		{#if isLoading}
			{#each sizes as { width, height }, i (i)}
				<div class="flex h-auto flex-col items-center justify-center">
					<div style="width: {width}px; height: {height}px;">
						<div class="skeleton h-full w-full rounded-none"></div>
					</div>
					<div class="skeleton mt-1 h-4 w-12"></div>
					<div class="skeleton mt-1 h-3 w-10"></div>
				</div>
			{/each}
		{:else}
			{#each images as image, i (`${i}:${image}`)}
				<ImagePreview
					{image}
					{color}
					{name}
					fallbackSize={sizes[i] ?? sizes[sizes.length - 1]}
					keepSize={rules.fixedSize?.includes(type)}
					proxy={proxied}
					bytes={files.value?.[i] ?? null}
					bytesLoading={proxied && files.loading}
					dark={darkBackground}
					blurred={unapproved && preferences.blur}
				/>
			{/each}
		{/if}
	</div>
</div>
