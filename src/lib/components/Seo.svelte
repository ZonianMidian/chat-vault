<script lang="ts">
	import type { User } from '#lib/types/common.ts';

	import {
		toOpenGraphLocale,
		applicationSchema,
		channelListSchema,
		breadcrumbSchema,
		type Breadcrumb,
		type PageImage,
		type ItemCard,
		webPageSchema,
		websiteSchema,
		type PageType,
		socialImage,
		type Schema,
		smallCard,
		cardImage,
		SITE_NAME,
		absolute,
		toJsonLd,
		CARD
	} from '#lib/seo.ts';
	import { providerKinds } from '#lib/providers/index.ts';
	import { describeError } from '#lib/utils/errors.ts';
	import { LANGUAGE_PARAM } from '#lib/i18n/index.ts';
	import { isDarkMode } from '#lib/tools/theme.ts';
	import { page } from '$app/state';
	import { onMount } from 'svelte';
	import { _ } from 'svelte-i18n';

	let {
		title = null,
		previewTitle = null,
		description = null,
		summary = null,
		primaryImage = null,
		movingImage = null,
		item = null,
		path = undefined,
		type = 'website',
		pageType = 'WebPage',
		noindex = false,
		breadcrumbs = null,
		schema = null,
		channels = null,
		source = null,
		keywords = null,
		datePublished = null,
		dateModified = null
	}: {
		title?: string | null;
		/** Shorter one for link previews, which show the rest in the description */
		previewTitle?: string | null;
		/** For link previews, and for search engines without a `summary` */
		description?: string | null;
		/** Full sentences for search engines */
		summary?: string | null;
		/** The card of the site when there is none */
		primaryImage?: PageImage | null;
		/** Animated version of `primaryImage`, for link previews only */
		movingImage?: PageImage | null;
		/** Link previews drawn for an emote, badge, paint, channel or set, instead of `primaryImage` */
		item?: ItemCard | null;
		path?: string | null;
		type?: 'website' | 'profile' | 'article';
		pageType?: PageType;
		noindex?: boolean;
		breadcrumbs?: Breadcrumb[] | null;
		schema?: Schema | null;
		channels?: User[] | null;
		source?: string | null;
		/** For the structured data, search engines ignore the `meta` */
		keywords?: string[] | null;
		datePublished?: Date | string | null;
		dateModified?: Date | string | null;
	} = $props();

	/** Characters. Search engines show less, but they read it all */
	const SEARCH_TEXT = 320;
	const PREVIEW_TEXT = 200;

	const origin = $derived(page.data.origin);
	const locale = $derived(page.data.locale);
	const alternates = $derived(page.data.locales.filter(({ code }) => code !== locale));
	const siteDescription = $derived(
		$_('landing.hero.description', { values: providerKinds(locale) })
	);
	const failed = $derived(!!page.error || (noindex && path === undefined));
	const api = $derived(!failed && page.url.pathname === '/api');
	const name = $derived(api ? $_('seo.api.title') : (title ?? SITE_NAME));
	const withSite = (text: string) => (text === SITE_NAME ? text : `${text} | ${SITE_NAME}`);
	const fullTitle = $derived(withSite(name));
	/** Link previews show the name of the site on their own */
	const socialTitle = $derived(api || failed ? name : (previewTitle ?? name));
	const fixedText = $derived(
		failed ? describeError(page.error, $_, page.status) : api ? $_('seo.api.description') : null
	);
	const searchText = $derived(
		fixedText ??
			clip(summary ?? description ?? siteDescription, SEARCH_TEXT).replaceAll('\n', ' ')
	);
	const previewText = $derived(
		fixedText ?? clip(description ?? summary ?? siteDescription, PREVIEW_TEXT)
	);

	/** At whole words, keeps the line breaks */
	function clip(content: string, limit: number): string {
		const text = content
			.replace(/[^\S\n\u00a0]+/g, ' ')
			.replace(/\s*\n\s*/g, '\n')
			.trim();
		if (text.length <= limit) return text;
		return `${text.slice(0, limit - 1).replace(/[\s,;:.]+\S*$/, '')}…`;
	}

	const canonicalPath = $derived(path === undefined ? page.url.pathname : path);
	const url = $derived(`${origin}${canonicalPath ?? page.url.pathname}`);

	const withOrigin = (image: PageImage): PageImage => ({
		...image,
		url: absolute(origin, image.url),
		caption: image.caption ?? name
	});
	const mainImage = $derived(withOrigin(primaryImage ?? cardImage('site')));
	const card = $derived(item ? withOrigin(item.card) : mainImage);
	const moving = $derived(item ? item.moving : movingImage);
	// Discord makes a gallery with every image it finds, other sites take the first one they accept
	const accepts = $derived(page.data.linkPreview);
	const previews = $derived(
		(accepts === 'moving' && moving
			? [withOrigin(moving)]
			: accepts === 'small' && moving
				? [withOrigin(smallCard(moving))]
				: accepts === 'still' || !moving
					? [card]
					: [withOrigin(moving), card]
		).map(socialImage)
	);
	const isCard = $derived(card.width === CARD.width);

	/** Discord sends no language when it opens the page, but the link may have one */
	function embedUrl(path: string): string {
		const target = new URL(path, origin);
		target.searchParams.set(LANGUAGE_PARAM, locale);
		return target.href;
	}

	const robots = $derived(
		noindex || failed
			? 'noindex, follow'
			: 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1'
	);

	const structuredData = $derived.by(() => {
		const mainEntity =
			canonicalPath === '/'
				? applicationSchema(origin, searchText, locale)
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
				description: searchText,
				image: mainImage,
				source,
				keywords,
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
	<meta name="description" content={searchText} />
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
	<meta property="og:title" content={socialTitle} />
	<meta property="og:description" content={previewText} />
	<meta property="og:type" content={type} />
	<!-- Some sites read this page again to make the preview -->
	<meta property="og:url" content={url + (item?.query ?? '')} />
	{#each previews as preview (preview.url)}
		<meta property="og:image" content={preview.url} />
		{#if preview.url.startsWith('https://')}
			<meta property="og:image:secure_url" content={preview.url} />
		{/if}
		{#if preview.type}
			<meta property="og:image:type" content={preview.type} />
		{/if}
		{#if preview.width && preview.height}
			<meta property="og:image:width" content={String(preview.width)} />
			<meta property="og:image:height" content={String(preview.height)} />
		{/if}
		<meta property="og:image:alt" content={preview.caption ?? name} />
	{/each}

	<meta name="twitter:card" content={isCard ? 'summary_large_image' : 'summary'} />
	<meta name="twitter:title" content={socialTitle} />
	<meta name="twitter:description" content={previewText} />
	{#if accepts !== 'moving'}
		<meta name="twitter:image" content={card.url} />
		<meta name="twitter:image:alt" content={card.caption ?? name} />
	{/if}

	{#if item && !failed}
		<link rel="discord:component-embed" type="application/json" href={embedUrl(item.embed)} />
	{/if}

	{#if !failed}
		<!-- eslint-disable-next-line svelte/no-at-html-tags -->
		{@html structuredData}
	{/if}
</svelte:head>
