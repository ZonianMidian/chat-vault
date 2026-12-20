import { fetchAllGlobalPaints } from '#lib/server/paints/fetchPaints.ts';
import { nonEmpty } from '#lib/server/load.ts';
import { endpoint } from '../../endpoint';

export const GET = endpoint(async () => ({ paints: await nonEmpty(fetchAllGlobalPaints()) }), {
	maxAge: 300
});
