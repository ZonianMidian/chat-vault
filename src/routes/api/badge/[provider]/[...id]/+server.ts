import { canonicalBadge, resolveBadge, fetchBadge } from '#lib/server/badges/fetchBadge.ts';
import { identifier, translator, provider } from '#lib/server/api/params.ts';
import { fetchExtras } from '#lib/server/badges/fetchExtras.ts';
import { optional } from '#lib/server/load.ts';
import { endpoint } from '../../../endpoint';

export const GET = endpoint(
	async ({ params, url }) => {
		const i18n = translator(url);
		const ref = await canonicalBadge(
			resolveBadge(
				provider(params.provider),
				identifier(params.id, /^[\w-]+(\/[\w-]+){0,2}$/)
			),
			i18n
		);
		const badge = await fetchBadge(ref, i18n);
		return { ...ref, badge, extras: await optional(fetchExtras(badge), null) };
	},
	{ maxAge: 300 }
);
