import type { PageServerLoad } from './$types';

import { redirectToCanonical, resolveOrFail, requireParam } from '#lib/server/params.ts';
import { emptyExtras, fetchExtras } from '#lib/server/emotes/fetchExtras.ts';
import { resolveEmote, fetchEmote } from '#lib/server/emotes/fetchEmote.ts';
import { fetchVariants } from '#lib/server/emotes/fetchVariants.ts';
import { imageFileSizes } from '#lib/server/metadata/files.ts';
import { critical, optional } from '#lib/server/load.ts';
import { deferred } from '#lib/server/crawlers.ts';

export const load: PageServerLoad = async (event) => {
	const { params, url } = event;

	const ref = resolveOrFail(() => resolveEmote(params.provider, requireParam(params.id)));
	redirectToCanonical(url, [params.provider, params.id], [ref.provider, ref.id]);

	const emote = fetchEmote(ref);
	const extras = optional(emote.then(fetchExtras), emptyExtras());
	const variants = optional(emote.then(fetchVariants), []);

	return {
		...ref,
		...(await critical(event, { emote })),
		...(await deferred(event, { extras, variants }, ['extras'])),
		fileSizes: optional(
			emote.then(({ provider, images }) => imageFileSizes(provider, 'emote', images)),
			null
		)
	};
};
