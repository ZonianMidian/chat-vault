<script lang="ts">
	import type { ChannelData, Roles } from '#lib/types/common.ts';

	import { providerName, providerLogo } from '#lib/providers/index.ts';
	import { getPreferences } from '#lib/tools/preferences.svelte.ts';
	import { ChevronDown, Globe, Users } from '@lucide/svelte';
	import { tooltip } from '#lib/tools/tooltip.svelte.ts';
	import { DEFAULT_COLOR } from '#lib/utils/color.ts';
	import { displayImage } from '#lib/utils/index.ts';
	import { date, _ } from 'svelte-i18n';
	import { resolve } from '$app/paths';

	import StreamButton from '#lib/components/channel/StreamButton.svelte';
	import MediaImage from '#lib/components/MediaImage.svelte';

	let { channel }: { channel: ChannelData } = $props();

	const preferences = getPreferences();

	const user = $derived(channel.user);
	const providerLabel = $derived(providerName(channel.provider));

	const roleLabels: [keyof Roles, string][] = [
		['isStaff', 'channel.staff'],
		['isPartner', 'channel.partner'],
		['isAffiliate', 'channel.affiliate']
	];

	const roles = $derived(roleLabels.filter(([role]) => user.roles[role]));

	let brokenIcons = $state<Record<string, boolean>>({});

	const bioId = $props.id();
	let bioEl = $state<HTMLParagraphElement>();
	let bioOpen = $state(false);
	let bioLong = $state(false);

	// Measured only while clamped
	$effect(() => {
		const el = bioEl;
		void user.bio;
		if (!el || bioOpen) return;

		const measure = () => (bioLong = el.scrollHeight > el.clientHeight + 1);
		const observer = new ResizeObserver(measure);
		observer.observe(el);
		measure();

		return () => observer.disconnect();
	});

	function checkIcon(event: Event, url: string) {
		const img = event.currentTarget as HTMLImageElement;
		if (img.naturalWidth <= 1 || img.naturalHeight <= 1) brokenIcons[url] = true;
	}
</script>

<div
	class="relative h-50 w-full rounded-lg bg-cover bg-center sm:h-70"
	style="{user.images.banner
		? `background-image: url('${displayImage(user.images.banner)}');`
		: ''} background-color: {user.backgroundColor}"
>
	<div
		class="absolute top-2 left-4 flex flex-wrap gap-2 md:top-auto md:right-4 md:bottom-2 md:left-auto"
	>
		{#each user.socials as social (social.url)}
			<a
				class="bg-base-100/85 hover:bg-base-100 text-base-content still:transition-none flex h-10 w-10 items-center justify-center rounded-full shadow-xs transition-[background-color,transform] duration-150 hover:-translate-y-0.5 active:scale-[0.97] sm:h-8 sm:w-8"
				rel="external noopener noreferrer"
				aria-label={social.title}
				{@attach tooltip(() => ({ title: social.title }))}
				target="_blank"
				href={social.url}
			>
				{#if brokenIcons[social.url]}
					<Globe class="h-5 w-5 opacity-75" aria-hidden="true" />
				{:else}
					<img
						draggable="false"
						src={social.icon}
						alt=""
						width="20"
						height="20"
						loading="lazy"
						decoding="async"
						class="h-5 w-5 rounded-xs"
						onload={(event) => checkIcon(event, social.url)}
						onerror={() => (brokenIcons[social.url] = true)}
					/>
				{/if}
			</a>
		{/each}
	</div>
</div>

<div class="container mx-auto -mt-14 px-4 md:px-8 lg:px-16">
	<div class="flex flex-col items-center md:flex-row">
		<div class="border-base-100 relative flex rounded-lg border-2 backdrop-blur-md">
			<MediaImage
				src={user.images.avatar}
				alt={user.username}
				width={152}
				height={152}
				fallback="avatar"
				fit="cover"
				loading="eager"
				class="size-38 rounded-md"
			/>
		</div>

		<div class="mt-3 ml-0 min-w-0 text-center md:mt-12 md:ml-6 md:text-left">
			<h1
				class="flex max-w-full items-center justify-center gap-2 text-2xl font-semibold md:justify-start md:text-3xl"
				style:color={preferences.nameColor(user.color ?? DEFAULT_COLOR)}
			>
				{#if user.badge}
					<a
						href={resolve('/badge/[provider]/[...id]', {
							provider: channel.provider,
							id: `${user.badge.id}/${user.badge.version}`
						})}
						class="inline-flex shrink-0 items-center transition-opacity hover:opacity-80"
						aria-label={user.badge.title}
						{@attach tooltip(() => (user.badge ? { title: user.badge.title } : null))}
					>
						<img
							class="block size-5 object-contain md:size-6"
							width="24"
							height="24"
							loading="lazy"
							decoding="async"
							draggable="false"
							src={user.badge.image}
							alt=""
						/>
					</a>
				{/if}
				<span class="min-w-0 truncate">{user.username}</span>
				{#each roles as [role, label] (role)}
					<span
						role="img"
						aria-label={$_(label)}
						class="inline-flex shrink-0 items-center"
						{@attach tooltip(() => ({ title: $_(label) }))}
					>
						<img
							class="block h-7 w-7 md:h-8 md:w-8"
							width="32"
							height="32"
							loading="lazy"
							decoding="async"
							src={`/icons/${role}.svg`}
							alt=""
							draggable="false"
						/>
					</span>
				{/each}
			</h1>
			{#if user.createdAt}
				<p class="text-muted mt-0.5 text-sm font-medium">
					{$date(new Date(user.createdAt), { dateStyle: 'long' })}
				</p>
			{/if}
			<p class="mt-1.5 flex justify-center md:justify-start">
				<span
					class="bg-info/12 text-ink-info inline-flex items-center gap-1.5 rounded-md px-2.5 py-0.5 text-sm font-medium tabular-nums"
				>
					<Users class="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
					{$_('channel.followers', { values: { count: user.followers } })}
				</span>
			</p>
		</div>

		<div
			class="mt-2 ml-auto flex w-full shrink-0 items-center justify-between md:mt-8 md:w-auto md:flex-col md:space-y-5"
		>
			<div>
				<a
					class="still:transition-none inline-flex transition-[opacity,transform] duration-150 hover:scale-[1.04] hover:opacity-85 active:scale-[0.96]"
					aria-label={providerLabel}
					{@attach tooltip(() => ({ title: providerLabel }))}
					href={channel.source}
					rel="external noopener noreferrer"
					target="_blank"
				>
					<img
						src={providerLogo(channel.provider)}
						alt=""
						width="48"
						height="48"
						loading="lazy"
						decoding="async"
						draggable="false"
						class="h-12 w-12"
					/>
				</a>
			</div>
			<div>
				<StreamButton stream={user.stream} offline={user.offline} />
			</div>
		</div>
	</div>
	{#if user.bio}
		<div class="my-2">
			<p
				bind:this={bioEl}
				id={bioId}
				class={[
					'max-w-none text-center wrap-break-word whitespace-pre-line md:text-left',
					{ 'line-clamp-4': !bioOpen }
				]}
			>
				{user.bio}
			</p>
			{#if bioLong}
				<button
					type="button"
					aria-expanded={bioOpen}
					aria-controls={bioId}
					class="text-ink-accent hover:text-ink-primary still:transition-none mx-auto mt-1 flex cursor-pointer items-center gap-1 text-sm font-medium transition-colors md:mx-0"
					onclick={() => (bioOpen = !bioOpen)}
				>
					{bioOpen ? $_('common.less') : $_('common.more')}
					<ChevronDown
						class="still:transition-none h-4 w-4 transition-transform duration-200 {bioOpen
							? 'rotate-180'
							: ''}"
						aria-hidden="true"
					/>
				</button>
			{/if}
		</div>
	{/if}
</div>
