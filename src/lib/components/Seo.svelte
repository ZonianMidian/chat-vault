<script lang="ts">
	import type { User } from '#lib/types/common.ts';

	import {
		toOpenGraphLocale,
		applicationSchema,
		channelListSchema,
		breadcrumbSchema,
		type Breadcrumb,
		type PageImage,
		webPageSchema,
		websiteSchema,
		type PageType,
		socialImage,
		type Schema,
		SITE_NAME,
		absolute,
		toJsonLd
	} from '#lib/seo.ts';
	import { providerKinds } from '#lib/providers/index.ts';
	import { describeError } from '#lib/utils/errors.ts';
	import { isDarkMode } from '#lib/tools/theme.ts';
	import { page } from '$app/state';
	import { onMount } from 'svelte';
	import { _ } from 'svelte-i18n';

	const logo: PageImage = {
		url: '/web-app-manifest-512x512.png',
		width: 512,
		height: 512,
		caption: SITE_NAME
	};

	let {
		title = null,
		description = null,
		image = null,
		primaryImage = null,
		path = undefined,
		type = 'website',
		pageType = 'WebPage',
		noindex = false,
		breadcrumbs = null,
		schema = null,
		channels = null,
		source = null,
		datePublished = null,
		dateModified = null
	}: {
		title?: string | null;
		description?: string | null;
		image?: string | null;
		primaryImage?: PageImage | null;
		path?: string | null;
		type?: 'website' | 'profile' | 'article';
		pageType?: PageType;
		noindex?: boolean;
		breadcrumbs?: Breadcrumb[] | null;
		schema?: Schema | null;
		channels?: User[] | null;
		source?: string | null;
		datePublished?: Date | string | null;
		dateModified?: Date | string | null;
	} = $props();

	const origin = $derived(page.url.origin);
	const locale = $derived(page.data.locale);
	const alternates = $derived(page.data.locales.filter(({ code }) => code !== locale));
	const siteDescription = $derived(
		$_('landing.hero.description', { values: providerKinds(locale) })
	);
	const failed = $derived(!!page.error || (noindex && path === undefined));
	const api = $derived(!failed && page.url.pathname === '/api');
	const name = $derived(api ? $_('seo.api.title') : (title ?? SITE_NAME));
	const fullTitle = $derived(name === SITE_NAME ? name : `${name} | ${SITE_NAME}`);
	const summary = $derived.by(() => {
		if (failed) return describeError(page.error, $_, page.status);
		if (api) return $_('seo.api.description');
		const content =
			source || primaryImage
				? `${name} · ${description ?? siteDescription}`
				: (description ?? siteDescription);
		const text = content.replace(/\s+/g, ' ').trim();
		return text.length > 200 ? `${text.slice(0, 197)}...` : text;
	});

	const canonicalPath = $derived(path === undefined ? page.url.pathname : path);
	const url = $derived(`${origin}${canonicalPath ?? page.url.pathname}`);

	const mainImage = $derived.by((): PageImage => {
		const chosen = primaryImage ?? (image ? { url: image } : logo);
		return {
			...chosen,
			url: absolute(origin, chosen.url),
			caption: chosen.caption ?? name
		};
	});
	const preview = $derived(socialImage(mainImage));

	const robots = $derived(
		noindex || failed
			? 'noindex, follow'
			: 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1'
	);

	const structuredData = $derived.by(() => {
		const mainEntity =
			canonicalPath === '/'
				? applicationSchema(origin, summary, locale)
				: channels
					? channelListSchema(channels, { origin, name, url })
					: schema;
		const schemas = [
			websiteSchema(origin, siteDescription, locale, [
				{ name: $_('emote.search'), path: '/emote/search' },
				{ name: $_('channel.search'), path: '/channel/search' }
			]),
			webPageSchema({
				origin,
				url,
				locale,
				type: pageType,
				name,
				title: fullTitle,
				description: summary,
				image: mainImage,
				source,
				datePublished,
				dateModified,
				mainEntity
			})
		];
		if (breadcrumbs?.length) schemas.push(breadcrumbSchema(origin, url, breadcrumbs));
		return toJsonLd(schemas);
	});

	const themeColors = { dark: '#1e1e2e', light: '#eff1f5' };
	let theme = $state<'dark' | 'light' | null>(null);
	const activeTheme = $derived(theme ?? page.data.theme);

	onMount(() => isDarkMode.subscribe((dark) => (theme = dark ? 'dark' : 'light')));
</script>

<svelte:head>
	<title>{fullTitle}</title>
	<meta name="description" content={summary} />
	<meta name="robots" content={robots} />

	<link rel="sitemap" type="application/xml" href="/sitemap.xml" />
	{#if !failed && canonicalPath !== null}
		<link rel="canonical" href={url} />
	{/if}

	{#if activeTheme}
		<meta name="theme-color" content={themeColors[activeTheme]} />
	{:else}
		<meta
			name="theme-color"
			media="(prefers-color-scheme: light)"
			content={themeColors.light}
		/>
		<meta name="theme-color" media="(prefers-color-scheme: dark)" content={themeColors.dark} />
	{/if}

	<meta property="og:site_name" content={SITE_NAME} />
	<meta property="og:locale" content={toOpenGraphLocale(locale)} />
	{#each alternates as { code } (code)}
		<meta property="og:locale:alternate" content={toOpenGraphLocale(code)} />
	{/each}
	<meta property="og:title" content={fullTitle} />
	<meta property="og:description" content={summary} />
	<meta property="og:type" content={type} />
	<meta property="og:url" content={url} />
	<meta property="og:image" content={preview.url} />
	<meta property="og:image:type" content={preview.type} />
	{#if preview.url.startsWith('https://')}
		<meta property="og:image:secure_url" content={preview.url} />
	{/if}
	{#if preview.width && preview.height}
		<meta property="og:image:width" content={String(preview.width)} />
		<meta property="og:image:height" content={String(preview.height)} />
	{/if}
	<meta property="og:image:alt" content={preview.caption ?? name} />

	<meta name="twitter:card" content="summary" />
	<meta name="twitter:title" content={fullTitle} />
	<meta name="twitter:description" content={summary} />
	<meta name="twitter:image" content={preview.url} />
	<meta name="twitter:image:alt" content={preview.caption ?? name} />

	{#if !failed}
		<!-- eslint-disable-next-line svelte/no-at-html-tags -->
		{@html structuredData}
	{/if}
</svelte:head>
