import { fetchAllGlobalEmotes } from '#lib/server/emotes/fetchGlobals.ts';
import { nonEmpty } from '#lib/server/load.ts';
import { endpoint } from '../../endpoint';

export const GET = endpoint(async () => ({ emotes: await nonEmpty(fetchAllGlobalEmotes()) }), {
	maxAge: 300
});
