import type { Extras } from '#lib/types/common.ts';
import type { PageServerLoad } from './$types';

import { canonicalBadge, resolveBadge, fetchBadge } from '#lib/server/badges/fetchBadge.ts';
import { redirectToCanonical, resolveOrFail, requireParam } from '#lib/server/params.ts';
import { LateUsage, badgeKey } from '#lib/server/metadata/usage.ts';
import { getServerProvider } from '#lib/server/providers/index.ts';
import { fetchExtras } from '#lib/server/badges/fetchExtras.ts';
import { imageFileSizes } from '#lib/server/metadata/files.ts';
import { critical, optional } from '#lib/server/load.ts';
import { otherBadges } from '#lib/server/suggestions.ts';
import { createTranslator } from '#lib/server/i18n.ts';
import { deferred } from '#lib/server/crawlers.ts';

export const load: PageServerLoad = async (event) => {
	const { params, url, locals } = event;

	const i18n = createTranslator(locals.locale);
	const ref = await canonicalBadge(
		resolveOrFail(() => resolveBadge(params.provider, requireParam(params.id))),
		i18n
	);
	redirectToCanonical(url, [params.provider, params.id], [ref.provider, ref.id]);

	const late = new LateUsage();
	const badge = fetchBadge(ref, i18n, late);
	const extras = optional<Extras | null>(badge.then(fetchExtras), null);
	const globals = optional(
		badge.then((item) => otherBadges(item, i18n)),
		[]
	);

	const usage = badge
		.then(async (item) =>
			item.global ? ((await late.collect())[item.provider]?.[badgeKey(item)] ?? null) : null
		)
		.catch(() => null);

	return {
		...ref,
		canListUsers: !!getServerProvider(ref.provider)?.badgeUsers,
		...(await critical(event, { badge })),
		...(await deferred(event, { extras, globals, usage }, ['extras', 'usage'])),
		fileSizes: optional(
			badge.then(({ provider, images }) => imageFileSizes(provider, 'badge', images)),
			null
		)
	};
};
