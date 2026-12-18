<script lang="ts">
	import type { User } from '#lib/types/common.ts';

	import { providerName, providerLogo } from '#lib/providers/index.ts';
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

	function ownerHref(owner: User, provider: string): ReturnType<typeof resolve> {
		const login = channelLogin(owner);

		return login
			? resolve(`/channel/[provider]/[login]#${provider}`, {
					provider: owner.platform,
					login
				})
			: resolve('/channel/search');
	}
</script>

{#snippet providerIcon()}
	<img
		src={providerLogo(provider)}
		alt=""
		width="28"
		height="28"
		loading="lazy"
		decoding="async"
		class="h-7 w-7"
		draggable="false"
	/>
{/snippet}

<div class="flex items-center gap-2">
	{#if isLoading}
		<div class="skeleton h-7 w-7 rounded-sm"></div>
		<div class="skeleton h-5 w-24"></div>
		<div class="ml-auto">
			<div class="skeleton h-7 w-24"></div>
		</div>
	{:else}
		{#if owner}
			<a
				in:appear
				href={ownerHref(owner, provider)}
				class="group still:transition-none flex min-w-0 items-center gap-2 transition-[opacity,transform] duration-150 hover:opacity-90 active:scale-[0.98]"
				aria-label="{providerName(owner.platform)}: {owner.username}"
			>
				<MediaImage
					src={owner.avatar}
					alt=""
					width={28}
					height={28}
					fallback="avatar"
					fit="cover"
					class="size-7 rounded-sm"
				/>
				<span
					class="text-base-content group-hover:text-ink-info still:transition-none truncate text-xl font-medium transition-colors duration-150"
				>
					{owner.username}
				</span>
			</a>
		{/if}

		<div in:appear class="ml-auto shrink-0">
			{#if source}
				<a
					class="group still:transition-none flex items-center gap-3 transition-[opacity,transform] duration-150 hover:opacity-90 active:scale-[0.98]"
					rel="external noopener noreferrer"
					draggable="false"
					target="_blank"
					href={source}
				>
					<span
						class="group-hover:text-ink-accent still:transition-none flex-1 text-xl font-semibold transition-colors duration-150"
					>
						{providerLabel}
					</span>
					<span
						class="still:transition-none inline-flex transition-transform duration-150 group-hover:translate-x-0.5"
					>
						{@render providerIcon()}
					</span>
				</a>
			{:else}
				<div class="flex items-center gap-3">
					<span class="flex-1 text-xl font-semibold">{providerLabel}</span>
					{@render providerIcon()}
				</div>
			{/if}
		</div>
	{/if}
</div>
