import type { LayoutServerLoad } from './$types';

import { readPreferences } from '#lib/tools/preferences.svelte.ts';
import { paintProviders } from '#lib/server/providers/index.ts';
import { linkPreview } from '#lib/server/crawlers.ts';
import { getLocaleNames } from '#lib/server/i18n.ts';
import { LANGUAGE_PARAM } from '#lib/i18n/index.ts';

export const load: LayoutServerLoad = ({ locals, cookies, url, request }) => ({
	locale: locals.locale,
	// Read here so the language is loaded again when it changes between pages
	forcedLocale: url.searchParams.has(LANGUAGE_PARAM),
	theme: locals.theme,
	origin: locals.origin,
	linkPreview: linkPreview(request),
	locales: getLocaleNames(),
	paintProviders,
	preferences: readPreferences((name) => cookies.get(name))
});
