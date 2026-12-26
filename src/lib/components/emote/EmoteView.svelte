<script lang="ts">
	import type { FileSizes } from '#lib/components/details/Images.svelte';
	import type { Variant, Extras, Emote } from '#lib/types/common.ts';

	import { emoteFacts, withExtras, writeFacts, motionOf, ownerOf } from '#lib/facts.ts';
	import { itemPreview, emoteSchema, itemCard } from '#lib/seo.ts';
	import { emoteSummary, accessText } from '#lib/summary.ts';
	import { providerName } from '#lib/providers/index.ts';
	import { pending } from '#lib/tools/pending.svelte.ts';
	import { isEmoteIndexable } from '#lib/indexing.ts';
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

	const item = $derived(withExtras(emote, extras.value));

	const createdAt = $derived(emote.createdAt ?? extras.value?.createdAt ?? null);
	const deletedAt = $derived(extras.value?.deletedAt ?? null);

	const description = $derived(writeFacts(emoteFacts(emote, extras.value)));

	const provider = $derived(providerName(emote.provider));
	const author = $derived(ownerOf(emote)?.username);
	const labels = $derived({
		name: emote.name,
		provider,
		owner: author ?? '',
		global: String(emote.global),
		motion: motionOf(emote)
	});

	const writer = $derived({ t: $_, locale: page.data.locale });
	const summary = $derived(emoteSummary(emote, extras.value, writer));

	const setName = $derived.by(() => {
		if (!item.setId) return null;

		const name = $_('set.title', {
			values: { user: (!item.global && item.owner?.username) || provider }
		});
		const subtitle =
			(item.global && 'set.global') ||
			(item.tier && 'set.tier') ||
			(item.type === 'FOLLOWER' && 'set.follower') ||
			(item.type === 'BITS_BADGE_TIERS' && 'set.bits') ||
			null;

		return subtitle ? `${name} - ${$_(subtitle, { values: { tier: item.tier ?? '' } })}` : name;
	});

	const url = $derived(page.data.origin + page.url.pathname);
	const schema = $derived(
		emoteSchema(item, {
			origin: page.data.origin,
			credit: provider,
			setName,
			usageName: `${$number(emote.channels.total)} ${$_('navbar.channels')}`,
			description: summary,
			access: accessText(item, writer),
			createdAt,
			deletedAt,
			url
		})
	);
</script>

<Seo
	title={$_(author ? 'seo.emote.title_by' : 'seo.emote.title', { values: labels })}
	previewTitle={$_('seo.emote.title', { values: labels })}
	noindex={!extras.loading && !isEmoteIndexable(emote, extras.value)}
	path={page.url.pathname}
	pageType="ItemPage"
	breadcrumbs={[
		{ name: $_('navbar.emotes'), path: '/emote' },
		emote.global
			? { name: $_('global.emote'), path: '/emote/global' }
			: emote.special
				? { name: $_('special.emote'), path: '/emote/special' }
				: emote.owner?.username
					? { name: emote.owner.username, path: getChannelPath(emote.owner) }
					: null,
		{ name: emote.name }
	].filter((crumb) => crumb !== null)}
	datePublished={createdAt}
	source={emote.source}
	primaryImage={itemPreview(page.data.origin, 'emote', emote)}
	item={itemCard(page.url.pathname, {
		moving: !!emote.animated
	})}
	{description}
	{summary}
	{schema}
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
