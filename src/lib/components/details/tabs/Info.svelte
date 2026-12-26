<script lang="ts">
	import {
		SquareMousePointer,
		CircleCheckBig,
		CalendarPlus,
		TextInitial,
		CalendarX2,
		Shredder,
		Palette,
		CircleX,
		Folder,
		Users,
		Brush,
		Coins,
		Film,
		Lock,
		Tags,
		Eye
	} from '@lucide/svelte';
	import {
		typeLabels,
		type Badge,
		type Emote,
		type Paint,
		type User
	} from '#lib/types/common.ts';
	import { getProvider } from '#lib/providers/index.ts';
	import { channelLogin } from '#lib/utils/index.ts';
	import { number, date, _ } from 'svelte-i18n';
	import { resolve } from '$app/paths';

	import MenuContent from '#lib/components/MenuContent.svelte';
	import TabContent from '#lib/components/TabContent.svelte';

	let {
		item,
		type,
		isActive,
		showUserCount,
		createdAt = null,
		deletedAt = null
	}: {
		item: Emote | Badge | Paint | null;
		type: 'emote' | 'badge' | 'paint';
		isActive: boolean;
		showUserCount: boolean;
		createdAt?: Date | string | null;
		deletedAt?: Date | string | null;
	} = $props();

	const placeholderCount = 5;

	const emote = $derived(type === 'emote' ? (item as Emote | null) : null);
	const badge = $derived(type === 'badge' ? (item as Badge | null) : null);
	const paint = $derived(type === 'paint' ? (item as Paint | null) : null);

	const cosmetic = $derived(badge ?? paint);
	const listed = $derived(emote ?? badge);
	const artists = $derived(emote?.artist ? [emote.artist] : (cosmetic?.artists ?? []));

	const isDeleted = $derived(!!listed?.deleted || !!deletedAt);

	const value = 'text-ink-sky';
	const linkValue = 'text-ink-sky link hover:decoration-2';

	function artistHref(artist: User): ReturnType<typeof resolve> | null {
		if (!getProvider(artist.platform)?.channel) return null;
		const login = channelLogin(artist);

		return login
			? resolve('/channel/[provider]/[login]', { provider: artist.platform, login })
			: resolve('/channel/search');
	}
</script>

<TabContent {isActive}>
	<ul class={['menu menu-horizontal bg-base-100 w-full', { 'animate-tab-in': isActive }]}>
		{#if !item}
			{#each Array.from({ length: placeholderCount }, (_, i) => i) as index (index)}
				<li>
					<div class="flex items-center gap-2">
						<div class="skeleton h-4 w-4 rounded"></div>
						<div class="skeleton h-4 w-32"></div>
					</div>
				</li>
			{/each}
		{:else}
			{#if badge && isDeleted}
				<MenuContent
					icon={Shredder}
					label="emote.info.status.label"
					valueClass="text-ink-error"
					content={$_('emote.info.status.deleted')}
				/>
			{/if}

			{#if emote}
				<MenuContent
					icon={isDeleted ? Shredder : emote.public ? Eye : Lock}
					label="emote.info.status.label"
					valueClass={isDeleted ? 'text-ink-error' : value}
					content={isDeleted
						? $_('emote.info.status.deleted')
						: emote.public
							? $_('emote.info.status.public')
							: $_('emote.info.status.private')}
				/>
			{/if}

			{#if createdAt}
				<MenuContent
					icon={CalendarPlus}
					label="common.info.created"
					valueClass={value}
					content={$date(new Date(createdAt), { format: 'long' })}
				/>
			{/if}

			{#if deletedAt}
				<MenuContent
					icon={CalendarX2}
					label="common.info.removed"
					valueClass={value}
					content={$date(new Date(deletedAt), { format: 'long' })}
				/>
			{/if}

			{#each artists as artist (artist.source)}
				<MenuContent
					icon={Brush}
					label="emote.info.artist"
					internalHref={artistHref(artist)}
					valueClass={linkValue}
					content={artist.username}
				/>
			{/each}

			{#if listed?.type}
				<MenuContent
					icon={Tags}
					label="emote.info.type.label"
					valueClass={value}
					content={$_(typeLabels[listed.type] ?? 'common.unknown')}
				/>
			{/if}

			{#if listed?.cost}
				<MenuContent
					icon={Coins}
					label="badge.info.cost"
					valueClass={value}
					content={$_('badge.bits', { values: { cost: listed.cost } })}
				/>
			{/if}

			{#if listed?.tier}
				<MenuContent
					icon={Coins}
					label="emote.info.tier"
					valueClass={value}
					content={String(listed.tier)}
				/>
			{/if}

			{#if item?.animated != null}
				<MenuContent
					icon={Film}
					label="badge.info.animated"
					valueClass={value}
					content={item.animated ? $_('common.yes') : $_('common.no')}
				/>
			{/if}

			{#if badge?.color}
				<MenuContent
					icon={Palette}
					label="badge.info.color"
					valueClass={value}
					content={badge.color}
				/>
			{/if}

			{#if showUserCount && cosmetic?.uses != null}
				<MenuContent
					icon={Users}
					label="badge.info.users"
					valueClass="text-ink-info"
					content={$number(cosmetic.uses)}
				/>
			{/if}

			{#if cosmetic?.description && cosmetic.description !== cosmetic.name}
				<MenuContent
					icon={TextInitial}
					label="badge.info.description"
					valueClass={value}
					content={cosmetic.description}
				/>
			{/if}

			{#if badge?.clickAction}
				<MenuContent
					icon={SquareMousePointer}
					label="badge.info.action.label"
					valueClass={badge.clickURL ? linkValue : value}
					content={$_(`badge.info.action.${badge.clickAction.toLowerCase()}`)}
					externalHref={badge.clickURL || null}
				/>
			{/if}

			{#if emote && !isDeleted && !['GLOBALS', 'SMILIES'].includes(emote.type ?? '')}
				<MenuContent
					icon={emote.approved ? CircleCheckBig : CircleX}
					label="emote.info.approved"
					valueClass={emote.approved ? value : 'text-ink-error'}
					content={emote.approved ? $_('common.yes') : $_('common.no')}
				/>
			{/if}

			{#if listed?.setId}
				<MenuContent
					icon={Folder}
					label="emote.info.set"
					internalHref={resolve('/set/[provider]/[id]', {
						provider: listed.provider,
						id: listed.setId
					})}
					valueClass={linkValue}
					content={listed.setId}
				/>
			{/if}
		{/if}
	</ul>
</TabContent>
