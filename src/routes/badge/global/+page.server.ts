import type { PageServerLoad } from './$types';

import { fetchGlobalBadgeArchive } from '#lib/server/badges/fetchGlobals.ts';
import { LateUsage } from '#lib/server/metadata/usage.ts';
import { critical, nonEmpty } from '#lib/server/load.ts';
import { createTranslator } from '#lib/server/i18n.ts';

export const load: PageServerLoad = async (event) => {
	const late = new LateUsage();
	const badges = nonEmpty(fetchGlobalBadgeArchive(createTranslator(event.locals.locale), late));

	return { ...(await critical(event, { badges })), usage: late.collect(badges) };
};
