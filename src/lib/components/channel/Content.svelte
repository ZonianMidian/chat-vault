<script lang="ts">
	import type { ChannelContent, EmoteBadge, UserData, SubTier } from '#lib/types/common.ts';

	import { UUID } from '#lib/utils/index.ts';
	import { _ } from 'svelte-i18n';

	import ImageGrid from '#lib/components/ImageGrid.svelte';

	let {
		content,
		userData,
		provider
	}: { content: ChannelContent; userData: UserData; provider: string } = $props();

	interface Section {
		key: string;
		value: EmoteBadge | SubTier | null;
		tier?: number;
	}

	const sections = $derived<Section[]>(
		[
			{ key: 'follower', value: content.follower },
			{ key: 'sub', value: content.sub, tier: 1 },
			{ key: 'subT2', value: content.subT2, tier: 2 },
			{ key: 'subT3', value: content.subT3, tier: 3 },
			{ key: 'bits', value: content.bits },
			{ key: 'special_events', value: content.special },
			{ key: 'campaign', value: content.campaign }
		].filter(({ value }) => value && (value.emotes.length > 0 || value.badges.length > 0))
	);

	const showPoints = $derived(
		!!content.points && (userData.roles.isAffiliate || userData.roles.isPartner)
	);

	function getTitle({ key, value, tier }: Section): string {
		if (value && 'title' in value && value.title !== null) {
			return `${$_('set.tier', { values: { tier: tier || 1 } })}: ${value.title}`;
		}
		return $_(`set.${key}`);
	}
</script>

<div class="channel-content space-y-6">
	{#each sections as section (section.key)}
		{@const { value, tier } = section}

		{#if value}
			<section class="space-y-1">
				<h2 class="text-xl font-semibold">{getTitle(section)}</h2>

				<div class="space-y-4">
					{#if value.emotes.length > 0}
						<div>
							<h3
								class="text-muted mb-2 flex items-center gap-2 text-base font-medium"
							>
								<span>{$_('navbar.emotes')}</span>
								<span class="text-ink-secondary text-sm font-medium tabular-nums">
									{value.emotes.length}
								</span>
							</h3>
							<ImageGrid items={value.emotes} linkPrefix="emote" />
						</div>
					{/if}

					{#if value.badges.length > 0}
						<div class="space-y-4">
							<h3
								class="text-muted mb-2 flex items-center gap-2 text-base font-medium"
							>
								<span>{$_('navbar.badges')}</span>
								<span class="text-ink-secondary text-sm font-medium tabular-nums">
									{value.badges.length}
								</span>
							</h3>
							{#if 'flair' in value && value.flair}
								<ImageGrid
									items={[
										{
											id: 'flair',
											image: value.flair,
											name: $_('common.flair'),
											owner: null,
											version: `${Number(tier) * 1000}/${userData.id}`,
											provider
										}
									]}
									versionKey="version"
									linkPrefix="badge"
									nameKey="name"
								/>
							{/if}

							<ImageGrid
								items={value.badges}
								versionKey="version"
								linkPrefix="badge"
								nameKey="title"
							/>
						</div>
					{/if}
				</div>
			</section>
		{/if}
	{/each}

	{#if showPoints && content.points}
		<section class="space-y-1">
			<h2 class="text-xl font-semibold">{$_('channel.points')}</h2>

			<ImageGrid
				items={[
					{
						id: 'points',
						image: content.points.image,
						name: content.points.name,
						owner: null,
						version: `${content.points.image.match(UUID)}/${userData.id}`,
						provider
					}
				]}
			/>
		</section>
	{/if}
</div>
