import type { PageServerLoad } from './$types';

import {
	redirectToCanonical,
	resolveOrFail,
	searchParams,
	requireParam
} from '#lib/server/params.ts';
import { resolvePaint, fetchPaint } from '#lib/server/paints/fetchPaints.ts';
import { getServerProvider } from '#lib/server/providers/index.ts';
import { LateUsage } from '#lib/server/metadata/usage.ts';
import { critical } from '#lib/server/load.ts';

export const load: PageServerLoad = async (event) => {
	const { params, url } = event;
	searchParams(url, { text: 't', color: 'c' });

	const ref = resolveOrFail(() => resolvePaint(params.provider, requireParam(params.id)));
	redirectToCanonical(url, [params.provider, params.id], [ref.provider, ref.id]);

	const late = new LateUsage();
	const paint = fetchPaint(ref, late);

	return {
		...ref,
		canListUsers: !!getServerProvider(ref.provider)?.paintUsers,
		...(await critical(event, { paint })),
		usage: paint
			.then(async (item) => (await late.collect())[item.provider]?.[item.id] ?? null)
			.catch(() => null)
	};
};
