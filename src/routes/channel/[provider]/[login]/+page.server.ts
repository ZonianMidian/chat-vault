import type { PageServerLoad } from './$types';

import { resolveChannel, fetchChannel } from '#lib/server/channels/fetchChannel.ts';
import { redirectToCanonical, requireParam } from '#lib/server/params.ts';
import { fetchChannelEmotes } from '#lib/server/channels/fetchEmotes.ts';
import { toHttpError, critical, optional } from '#lib/server/load.ts';
import { getServerProvider } from '#lib/server/providers/index.ts';
import { createTranslator } from '#lib/server/i18n.ts';
import { deferred } from '#lib/server/crawlers.ts';

export const load: PageServerLoad = async (event) => {
	const { params, url, locals } = event;

	const ref = await Promise.resolve()
		.then(() => resolveChannel(params.provider, requireParam(params.login)))
		.catch(toHttpError);
	redirectToCanonical(url, [params.provider, params.login], [ref.provider, ref.login]);

	const channel = fetchChannel(ref, createTranslator(locals.locale), { counts: false });
	const providers = optional(
		channel.then(({ user, provider }) =>
			fetchChannelEmotes(user.id, provider, { counts: false })
		),
		[]
	);

	return {
		...ref,
		...(await critical(event, { channel })),
		...(await deferred(event, { providers })),
		/** The page asks for the counts itself, only of the tab it shows */
		hasUsage: !!getServerProvider(ref.provider)?.usage?.tracksChat
	};
};
