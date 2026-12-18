<script lang="ts">
	import type { FileSizes } from '#lib/components/details/Images.svelte';

	import { type Variant, type Extras, typeLabels, type Emote } from '#lib/types/common.ts';
	import { largestImage, emoteSchema } from '#lib/seo.ts';
	import { providerName } from '#lib/providers/index.ts';
	import { pending } from '#lib/tools/pending.svelte.ts';
	import { getChannelPath } from '#lib/utils/text.ts';
	import { number, _ } from 'svelte-i18n';
	import { page } from '$app/state';

	import Details from '#lib/components/Details.svelte';
	import Seo from '#lib/components/Seo.svelte';

	let {
		emote,
		extras: extrasSource,
		variants: variantsSource,
		fileSizes = null
	}: {
		emote: Emote;
		extras: Promise<Extras | null> | Extras | null;
		variants: Promise<Variant[]> | Variant[];
		fileSizes?: Promise<FileSizes> | FileSizes;
	} = $props();

	const extras = pending<Extras | null>(() => extrasSource, null);
	const variants = pending<Variant[]>(() => variantsSource, []);

	const item = $derived.by((): Emote => {
		const extra = extras.value;
		if (!extra) return emote;

		const type = emote.type ?? extra.type ?? null;

		return {
			...emote,
			type,
			artist: emote.artist ?? extra.artist ?? null,
			tier: emote.tier || (type === 'SUBSCRIPTIONS' ? extra.tier : emote.tier),
			cost: emote.cost || (type === 'BITS_BADGE_TIERS' ? extra.cost : emote.cost)
		};
	});

	const createdAt = $derived(emote.createdAt ?? extras.value?.createdAt ?? null);
	const deletedAt = $derived(extras.value?.deletedAt ?? null);

	const image = $derived(emote.images[2] ?? emote.images[1] ?? emote.images[0]);
	const preview = $derived.by(() => {
		const largest = largestImage(page.url.origin, 'emote', emote);
		return largest && emote.approved === false ? { ...largest, blur: true } : largest;
	});

	const description = $derived(
		[
			`${emote.global ? '🌍 ' : ''}[${providerName(emote.provider)}]`,
			`👤 ${emote.owner?.username}`,
			`🏷️ ${emote.type == null ? $_('emote.info.status.deleted') : $_(typeLabels[emote.type] ?? 'emote.info.status.deleted')}`,
			emote.cost ? `💰 ${$_('badge.bits', { values: { cost: emote.cost } })}` : null,
			emote.tier ? `🧾 ${$_('set.tier', { values: { tier: emote.tier } })}` : null,
			emote.artist ? `🎨 ${emote.artist.username}` : null,
			emote.channels.total ? `👥 ${$number(emote.channels.total)}` : null
		]
			.filter(Boolean)
			.join(' · ')
	);

	const setName = $derived.by(() => {
		if (!item.setId) return null;

		const name = $_('set.title', { values: { user: item.owner?.username || 'Twitch' } });
		const subtitle =
			(item.setId === '0' && 'set.global') ||
			(item.tier && 'set.tier') ||
			(item.type === 'FOLLOWER' && 'set.follower') ||
			(item.type === 'BITS_BADGE_TIERS' && 'set.bits') ||
			null;

		return subtitle ? `${name} - ${$_(subtitle, { values: { tier: item.tier ?? '' } })}` : name;
	});

	const url = $derived(page.url.origin + page.url.pathname);
	const schema = $derived(
		emoteSchema(item, {
			origin: page.url.origin,
			credit: providerName(emote.provider),
			setName,
			usageName: `${$number(emote.channels.total)} ${$_('navbar.channels')}`,
			description,
			createdAt,
			url
		})
	);
</script>

<Seo
	title={`${$_('emote.label')}: ${emote.name}`}
	path={page.url.pathname}
	pageType="ItemPage"
	breadcrumbs={[
		{ name: $_('navbar.emotes'), path: '/emote' },
		emote.global
			? { name: $_('global.emote'), path: '/emote/global' }
			: emote.owner?.username
				? { name: emote.owner.username, path: getChannelPath(emote.owner) }
				: null,
		{ name: emote.name }
	].filter((crumb) => crumb !== null)}
	datePublished={createdAt}
	source={emote.source}
	primaryImage={preview}
	{description}
	{schema}
	{image}
/>

<Details
	type="emote"
	provider={emote.provider}
	{item}
	{createdAt}
	{deletedAt}
	related={extras.value?.related.list ?? []}
	origins={extras.value?.origin ?? []}
	variants={variants.value}
	relatedLoading={extras.loading}
	originLoading={extras.loading}
	variantsLoading={variants.loading}
	{fileSizes}
/>
