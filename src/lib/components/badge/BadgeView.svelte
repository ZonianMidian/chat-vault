<script lang="ts">
	import type { FileSizes } from '#lib/components/details/Images.svelte';

	import { type Extras, typeLabels, type Badge } from '#lib/types/common.ts';
	import { largestImage, badgeSchema } from '#lib/seo.ts';
	import { providerName } from '#lib/providers/index.ts';
	import { pending } from '#lib/tools/pending.svelte.ts';
	import { badgeUserDisplay } from '#lib/utils/usage.ts';
	import { resizeImageUrl } from '#lib/utils/index.ts';
	import { getChannelPath } from '#lib/utils/text.ts';
	import { page } from '$app/state';
	import { _ } from 'svelte-i18n';

	import Details from '#lib/components/Details.svelte';
	import Seo from '#lib/components/Seo.svelte';

	let {
		badge: initialBadge,
		canListUsers,
		usage = null,
		extras: extrasSource,
		fileSizes = null
	}: {
		badge: Badge;
		canListUsers: boolean;
		usage?: Promise<number | null> | number | null;
		extras: Promise<Extras | null> | Extras | null;
		fileSizes?: Promise<FileSizes> | FileSizes;
	} = $props();

	const extras = pending<Extras | null>(() => extrasSource, null);
	const late = pending<number | null>(() => usage, null);
	const badge = $derived(
		late.value == null ? initialBadge : { ...initialBadge, uses: late.value }
	);

	const createdAt = $derived(badge.createdAt ?? extras.value?.createdAt ?? null);
	const deletedAt = $derived(extras.value?.deletedAt ?? null);

	const image = $derived.by(() => {
		const source = badge.images.at(-1);
		if (!source) return null;

		return resizeImageUrl(source.startsWith('/') ? `${page.url.origin}${source}` : source, 72);
	});

	const description = $derived(
		badge.global
			? `🌍 [${providerName(badge.provider)}] · ${badge.description || badge.name}`
			: [
					`[${providerName(badge.provider)}]`,
					`👤 ${badge.owner?.username}`,
					`🏷️ ${badge.type == null ? $_('emote.info.status.deleted') : $_(typeLabels[badge.type] ?? 'emote.info.status.deleted')}`,
					badge.cost ? `💰 ${$_('badge.bits', { values: { cost: badge.cost } })}` : null,
					badge.tier ? `🧾 ${$_('set.tier', { values: { tier: badge.tier } })}` : null
				]
					.filter(Boolean)
					.join(' · ')
	);

	const url = $derived(page.url.origin + page.url.pathname);
	const schema = $derived(
		badgeSchema(badge, {
			origin: page.url.origin,
			credit: (badge.global && badge.owner?.username) || providerName(badge.provider),
			description,
			createdAt,
			url
		})
	);
</script>

<Seo
	title={`${$_('badge.label')}: ${badge.name}`}
	path={page.url.pathname}
	pageType="ItemPage"
	breadcrumbs={[
		{ name: $_('navbar.badges'), path: '/badge/global' },
		!badge.global && badge.owner?.username
			? { name: badge.owner.username, path: getChannelPath(badge.owner) }
			: null,
		{ name: badge.name }
	].filter((crumb) => crumb !== null)}
	datePublished={createdAt}
	source={badge.source}
	primaryImage={largestImage(page.url.origin, 'badge', badge)}
	{description}
	{schema}
	{image}
/>

<Details
	type="badge"
	provider={badge.provider}
	item={badge}
	userDisplay={badgeUserDisplay(badge.uses, canListUsers)}
	{createdAt}
	{deletedAt}
	related={badge.related.list}
	origins={extras.value?.origin ?? []}
	originLoading={extras.loading}
	{fileSizes}
/>
