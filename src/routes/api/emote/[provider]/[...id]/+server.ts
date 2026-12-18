import { emptyExtras, fetchExtras } from '#lib/server/emotes/fetchExtras.ts';
import { resolveEmote, fetchEmote } from '#lib/server/emotes/fetchEmote.ts';
import { fetchVariants } from '#lib/server/emotes/fetchVariants.ts';
import { identifier, provider } from '#lib/server/api/params.ts';
import { getProvider } from '#lib/providers/index.ts';
import { optional } from '#lib/server/load.ts';
import { endpoint } from '../../../endpoint';

export const GET = endpoint(
	async ({ params }) => {
		const name = provider(params.provider);
		const ref = resolveEmote(name, identifier(params.id, getProvider(name)?.emoteIdPattern));
		const emote = await fetchEmote(ref);
		const [extras, variants] = await Promise.all([
			optional(fetchExtras(emote), emptyExtras()),
			optional(fetchVariants(emote), [])
		]);
		return { ...ref, emote, extras, variants };
	},
	{ maxAge: 300 }
);
