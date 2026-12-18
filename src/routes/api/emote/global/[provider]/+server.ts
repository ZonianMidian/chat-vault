import { fetchGlobalEmotes } from '#lib/server/emotes/fetchGlobals.ts';
import { provider } from '#lib/server/api/params.ts';
import { nonEmpty } from '#lib/server/load.ts';
import { endpoint } from '../../../endpoint';

export const GET = endpoint(
	async ({ params }) => ({
		emotes: await nonEmpty(fetchGlobalEmotes(provider(params.provider)))
	}),
	{ maxAge: 300 }
);
