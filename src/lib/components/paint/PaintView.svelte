<script lang="ts">
	import type { Paints, Paint } from '#lib/types/common.ts';

	import { paintFacts, writeFacts, motionOf, describe } from '#lib/facts.ts';
	import { providerName } from '#lib/providers/index.ts';
	import { pending } from '#lib/tools/pending.svelte.ts';
	import { badgeUserDisplay } from '#lib/utils/usage.ts';
	import { cleanPaintText } from '#lib/utils/paints.ts';
	import { paintSchema, itemCard } from '#lib/seo.ts';
	import { parseColor } from '#lib/utils/color.ts';
	import { paintSummary } from '#lib/summary.ts';
	import { page } from '$app/state';
	import { _ } from 'svelte-i18n';

	import Details from '#lib/components/Details.svelte';
	import Seo from '#lib/components/Seo.svelte';

	let {
		paint: initialPaint,
		canListUsers,
		usage = null,
		globals: globalsSource = []
	}: {
		paint: Paint;
		canListUsers: boolean;
		usage?: Promise<number | null> | number | null;
		/** Other paints of the provider */
		globals?: Promise<Paints[]> | Paints[];
	} = $props();

	const globals = pending<Paints[]>(() => globalsSource, []);
	const late = pending<number | null>(() => usage, null);
	const paint = $derived(
		late.value == null ? initialPaint : { ...initialPaint, uses: late.value }
	);

	const text = $derived(describe(paint));
	const description = $derived(writeFacts(paintFacts(paint), { after: [text] }));

	const labels = $derived({
		name: paint.name,
		provider: providerName(paint.provider),
		global: 'true',
		motion: motionOf(paint)
	});
	const summary = $derived(paintSummary(paint, { t: $_, locale: page.data.locale }));

	/** The card shows the text and color of a shared link */
	const cardQuery = $derived.by(() => {
		const { searchParams } = page.url;
		const shared = {
			t: cleanPaintText(searchParams.get('t')),
			c: parseColor(searchParams.get('c'))?.slice(1)
		};
		const params = Object.entries(shared).flatMap(([key, value]) =>
			value ? `${key}=${value}` : []
		);
		return params.length ? `?${params.join('&')}` : '';
	});
	const item = $derived(
		itemCard(page.url.pathname, { section: 'og', query: cardQuery, moving: !!paint.animated })
	);

	const schema = $derived(
		paintSchema(paint, {
			origin: page.data.origin,
			url: page.data.origin + page.url.pathname,
			description: summary,
			image: { ...item.card, caption: paint.name },
			usageName: paint.uses ? $_('seo.users', { values: { count: paint.uses } }) : null
		})
	);
</script>

<Seo
	title={$_('seo.paint.title', { values: labels })}
	path={page.url.pathname}
	pageType="ItemPage"
	breadcrumbs={[{ name: $_('navbar.paints'), path: '/paint/global' }, { name: paint.name }]}
	datePublished={paint.createdAt}
	primaryImage={{ ...item.card, caption: paint.name }}
	{item}
	{description}
	{summary}
	{schema}
/>

<Details
	type="paint"
	provider={paint.provider}
	item={paint}
	userDisplay={badgeUserDisplay(paint.uses, canListUsers)}
	createdAt={paint.createdAt}
	globals={globals.value}
	globalsLoading={globals.loading}
/>
