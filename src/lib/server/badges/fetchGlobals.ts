import type { Badges } from '#lib/types/common.ts';
import type { Translator } from '../i18n';

import { type LateUsage, badgeUsage, withUses, badgeKey } from '../metadata/usage';
import { withBadgeDates, globalDates } from '../metadata/dates';
import { collectGlobals } from '../providers/globals';

/** With `late`, counts that miss their deadline are streamed to the page */
export function fetchAllGlobalBadges(i18n: Translator, late?: LateUsage): Promise<Badges[]> {
	return collectGlobals('Global Badges', ({ id, globalBadges }) => {
		if (!globalBadges) return;

		return Promise.all([
			globalBadges(i18n),
			globalDates('globalBadges', [id]),
			badgeUsage(id, undefined, late)
		]).then(([badges, dates, usage]) => {
			late?.show(id, badges.map(badgeKey));
			return withUses(withBadgeDates(badges, dates), usage, badgeKey);
		});
	});
}
