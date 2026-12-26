import { fetchAllSpecialEmotes } from '#lib/server/emotes/fetchSpecials.ts';
import { nonEmpty } from '#lib/server/load.ts';
import { endpoint } from '../../endpoint';

export const GET = endpoint(async () => ({ emotes: await nonEmpty(fetchAllSpecialEmotes()) }), {
	maxAge: 300
});
