<script lang="ts">
	import type { FileSizes } from '#lib/components/details/Images.svelte';
	import type { Badges, Extras, Badge } from '#lib/types/common.ts';

	import { badgeFacts, writeFacts, motionOf, describe } from '#lib/facts.ts';
	import { itemPreview, badgeSchema, itemCard } from '#lib/seo.ts';
	import { badgeSummary, accessText } from '#lib/summary.ts';
	import { providerName } from '#lib/providers/index.ts';
	import { pending } from '#lib/tools/pending.svelte.ts';
	import { badgeUserDisplay } from '#lib/utils/usage.ts';
	import { isBadgeIndexable } from '#lib/indexing.ts';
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
		globals: globalsSource = [],
		fileSizes = null
	}: {
		badge: Badge;
		canListUsers: boolean;
		usage?: Promise<number | null> | number | null;
		extras: Promise<Extras | null> | Extras | null;
		/** Other global badges of the provider */
		globals?: Promise<Badges[]> | Badges[];
		fileSizes?: Promise<FileSizes> | FileSizes;
	} = $props();

	const extras = pending<Extras | null>(() => extrasSource, null);
	const globals = pending<Badges[]>(() => globalsSource, []);
	const late = pending<number | null>(() => usage, null);
	const badge = $derived(
		late.value == null ? initialBadge : { ...initialBadge, uses: late.value }
	);

	const createdAt = $derived(badge.createdAt ?? extras.value?.createdAt ?? null);
	const deletedAt = $derived(extras.value?.deletedAt ?? null);

	const text = $derived(describe(badge));
	const description = $derived(writeFacts(badgeFacts(badge, extras.value), { after: [text] }));

	const labels = $derived({
		name: badge.name,
		provider: providerName(badge.provider),
		global: String(badge.global),
		motion: motionOf(badge)
	});
	const writer = $derived({ t: $_, locale: page.data.locale });
	const summary = $derived(badgeSummary(badge, extras.value, writer));

	const url = $derived(page.data.origin + page.url.pathname);
	const schema = $derived(
		badgeSchema(badge, {
			origin: page.data.origin,
			credit: (badge.global && badge.owner?.username) || providerName(badge.provider),
			description: summary,
			access: accessText(badge, writer),
			usageName: badge.uses ? $_('seo.users', { values: { count: badge.uses } }) : null,
			createdAt,
			deletedAt,
			url
		})
	);
</script>

<Seo
	title={$_('seo.badge.title', { values: labels })}
	noindex={!isBadgeIndexable(badge)}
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
	primaryImage={itemPreview(page.data.origin, 'badge', badge)}
	item={itemCard(page.url.pathname, { moving: !!badge.animated })}
	{description}
	{summary}
	{schema}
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
	globals={globals.value}
	globalsLoading={badge.global && globals.loading}
	{fileSizes}
/>
