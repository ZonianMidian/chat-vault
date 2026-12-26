import type { ProviderMeta } from '#lib/providers/types.ts';
import type { Badges } from '#lib/types/common.ts';
import type { Translator } from '../i18n';

import { type LateUsage, badgeUsage, withUses, badgeKey } from '../metadata/usage';
import { badgeRecordId, inRecordOrder, removedBadges } from '../metadata/records';
import { withImageMotion } from '#lib/server/metadata/files.ts';
import { withBadgeDates, globalDates } from '../metadata/dates';
import { translateDurations } from '#lib/utils/duration.ts';
import { collectGlobals } from '../providers/globals';
import { defaultLocale } from '#lib/i18n/index.ts';

/** With `late`, counts that miss their deadline are streamed to the page */
export function fetchAllGlobalBadges(
	i18n: Translator,
	late?: LateUsage,
	forProvider?: ProviderMeta
): Promise<Badges[]> {
	return collectGlobals('Global Badges', ({ id, meta, globalBadges }) => {
		if (!globalBadges) return;
		// Platforms share related badge sets, while extension IDs are local to each catalog
		if (
			forProvider &&
			forProvider.id !== id &&
			(forProvider.kind === 'extension' || meta.kind === 'extension')
		)
			return;

		return Promise.all([
			globalBadges(i18n).then((items) =>
				!forProvider && meta.detectMotion?.includes('badge')
					? withImageMotion(items)
					: items
			),
			globalDates('globalBadges', [id]),
			badgeUsage(id, undefined, late)
		]).then(([badges, dates, usage]) => {
			late?.show(id, badges.map(badgeKey));
			return withUses(
				withBadgeDates(translated(badges, i18n.locale), dates),
				usage,
				badgeKey
			);
		});
	});
}

/** The global badges and the ones each provider has removed, in the order of the records */
export async function fetchGlobalBadgeArchive(
	...args: Parameters<typeof fetchAllGlobalBadges>
): Promise<Badges[]> {
	const badges = await fetchAllGlobalBadges(...args);
	const providers = [...new Set(badges.map(({ provider }) => provider))];
	const archives = await Promise.all(
		providers.map(async (provider) => {
			const live = badges.filter((badge) => badge.provider === provider);
			const all = [...live, ...(await removedBadges(provider, live))];
			return inRecordOrder('badges', provider, all, badgeRecordId);
		})
	);

	return archives.flat();
}

const translated = (badges: Badges[], locale: string) =>
	locale === defaultLocale
		? badges
		: badges.map((badge) => ({
				...badge,
				title: translateDurations(badge.title, locale),
				...(badge.value && { value: translateDurations(badge.value, locale) })
			}));
