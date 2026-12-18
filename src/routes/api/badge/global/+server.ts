import { fetchAllGlobalBadges } from '#lib/server/badges/fetchGlobals.ts';
import { translator } from '#lib/server/api/params.ts';
import { nonEmpty } from '#lib/server/load.ts';
import { endpoint } from '../../endpoint';

export const GET = endpoint(
	async ({ url }) => ({ badges: await nonEmpty(fetchAllGlobalBadges(translator(url))) }),
	{ maxAge: 300 }
);
