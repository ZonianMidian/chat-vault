import { fetchSpecialEmotes } from '#lib/server/emotes/fetchSpecials.ts';
import { provider } from '#lib/server/api/params.ts';
import { endpoint } from '../../../endpoint';

export const GET = endpoint(
	async ({ params }) => ({ emotes: await fetchSpecialEmotes(provider(params.provider)) }),
	{ maxAge: 300 }
);
