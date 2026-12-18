import type { LayoutServerLoad } from './$types';

import { readPreferences } from '#lib/tools/preferences.svelte.ts';
import { getLocaleNames } from '#lib/server/i18n.ts';

export const load: LayoutServerLoad = ({ locals, cookies }) => ({
	locale: locals.locale,
	theme: locals.theme,
	locales: getLocaleNames(),
	preferences: readPreferences((name) => cookies.get(name))
});
