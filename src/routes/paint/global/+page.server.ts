import type { PageServerLoad } from './$types';

import { fetchAllGlobalPaints } from '#lib/server/paints/fetchPaints.ts';
import { LateUsage } from '#lib/server/metadata/usage.ts';
import { critical, nonEmpty } from '#lib/server/load.ts';

export const load: PageServerLoad = async (event) => {
	const late = new LateUsage();
	const paints = nonEmpty(fetchAllGlobalPaints(late));

	return { ...(await critical(event, { paints })), usage: late.collect(paints) };
};
