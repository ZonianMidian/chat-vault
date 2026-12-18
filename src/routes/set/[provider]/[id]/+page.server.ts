import type { PageServerLoad } from './$types';

import { redirectToCanonical, resolveOrFail, requireParam } from '#lib/server/params.ts';
import { resolveSet, fetchSet } from '#lib/server/sets/fetchSet.ts';
import { LateUsage } from '#lib/server/metadata/usage.ts';
import { critical } from '#lib/server/load.ts';

export const load: PageServerLoad = async (event) => {
	const { params, url } = event;

	const ref = resolveOrFail(() => resolveSet(params.provider, requireParam(params.id)));
	redirectToCanonical(url, [params.provider, params.id], [ref.provider, ref.id]);

	const late = new LateUsage();
	const set = fetchSet(ref, late);

	return {
		...ref,
		...(await critical(event, { set })),
		usage: late.collect(set)
	};
};
