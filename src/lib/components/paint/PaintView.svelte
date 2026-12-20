<script lang="ts">
	import type { Paint } from '#lib/types/common.ts';

	import { providerName } from '#lib/providers/index.ts';
	import { pending } from '#lib/tools/pending.svelte.ts';
	import { badgeUserDisplay } from '#lib/utils/usage.ts';
	import { page } from '$app/state';
	import { _ } from 'svelte-i18n';

	import Details from '#lib/components/Details.svelte';
	import Seo from '#lib/components/Seo.svelte';

	let {
		paint: initialPaint,
		canListUsers,
		usage = null
	}: {
		paint: Paint;
		canListUsers: boolean;
		usage?: Promise<number | null> | number | null;
	} = $props();

	const late = pending<number | null>(() => usage, null);
	const paint = $derived(
		late.value == null ? initialPaint : { ...initialPaint, uses: late.value }
	);

	const description = $derived(
		`🌍 [${providerName(paint.provider)}] · ${paint.description || paint.name}`
	);
</script>

<Seo
	title={`${$_('paint.label')}: ${paint.name}`}
	path={page.url.pathname}
	pageType="ItemPage"
	breadcrumbs={[{ name: $_('navbar.paints'), path: '/paint/global' }, { name: paint.name }]}
	datePublished={paint.createdAt}
	{description}
/>

<Details
	type="paint"
	provider={paint.provider}
	item={paint}
	userDisplay={badgeUserDisplay(paint.uses, canListUsers)}
	createdAt={paint.createdAt}
/>
