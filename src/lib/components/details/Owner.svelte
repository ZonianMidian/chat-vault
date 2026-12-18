<script lang="ts">
	import type { User } from '#lib/types/common.ts';

	import { providerName, providerLogo } from '#lib/providers/index.ts';
	import { tooltip } from '#lib/tools/tooltip.svelte.ts';
	import { channelLogin } from '#lib/utils/index.ts';
	import { appear } from '#lib/tools/motion.ts';
	import { resolve } from '$app/paths';

	import MediaImage from '#lib/components/MediaImage.svelte';

	let {
		provider,
		owner = null,
		source = null,
		isLoading = false
	}: {
		provider: string;
		owner?: User | null;
		source?: string | null;
		isLoading?: boolean;
	} = $props();

	const providerLabel = $derived(providerName(provider));

	function ownerHref(owner: User): ReturnType<typeof resolve> {
		const login = channelLogin(owner);

		return login
			? resolve('/channel/[provider]/[login]', { provider: owner.platform, login })
			: resolve('/channel/search');
	}
</script>

{#snippet providerIcon()}
	<img
		src={providerLogo(provider)}
		alt=""
		width="48"
		height="48"
		loading="lazy"
		decoding="async"
		draggable="false"
		class="h-12 w-12"
	/>
{/snippet}

<div class="flex items-center gap-2">
	{#if isLoading}
		<div class="skeleton h-12 w-12 rounded-sm"></div>
		<div class="skeleton h-8 w-32"></div>
		<div class="ml-auto">
			<div class="skeleton h-12 w-12"></div>
		</div>
	{:else}
		{#if owner}
			<a
				in:appear
				href={ownerHref(owner)}
				class="group still:transition-none flex min-w-0 items-center gap-2 transition-[opacity,transform] duration-150 hover:opacity-90 active:scale-[0.98]"
				aria-label="{providerName(owner.platform)}: {owner.username}"
			>
				<MediaImage
					src={owner.avatar}
					alt=""
					width={48}
					height={48}
					fallback="avatar"
					fit="cover"
					class="size-12 rounded-sm"
				/>
				<span
					class="text-base-content group-hover:text-ink-info still:transition-none truncate text-2xl font-medium transition-colors duration-150"
				>
					{owner.username}
				</span>
			</a>
		{/if}

		<div in:appear class="ml-auto shrink-0">
			{#if source}
				<a
					class="still:transition-none inline-flex transition-[opacity,transform] duration-150 hover:scale-[1.04] hover:opacity-85 active:scale-[0.96]"
					aria-label={providerLabel}
					{@attach tooltip(() => ({ title: providerLabel }))}
					rel="external noopener noreferrer"
					target="_blank"
					href={source}
				>
					{@render providerIcon()}
				</a>
			{:else}
				<span
					role="img"
					aria-label={providerLabel}
					class="inline-flex"
					{@attach tooltip(() => ({ title: providerLabel }))}
				>
					{@render providerIcon()}
				</span>
			{/if}
		</div>
	{/if}
</div>
