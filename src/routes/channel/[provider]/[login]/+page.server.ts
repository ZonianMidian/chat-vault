import type { PageServerLoad } from './$types';

import { resolveChannel, fetchChannel } from '#lib/server/channels/fetchChannel.ts';
import { redirectToCanonical, requireParam } from '#lib/server/params.ts';
import { fetchChannelEmotes } from '#lib/server/channels/fetchEmotes.ts';
import { toHttpError, critical, optional } from '#lib/server/load.ts';
import { LateUsage } from '#lib/server/metadata/usage.ts';
import { createTranslator } from '#lib/server/i18n.ts';
import { deferred } from '#lib/server/crawlers.ts';

export const load: PageServerLoad = async (event) => {
	const { params, url, locals } = event;

	const ref = await Promise.resolve()
		.then(() => resolveChannel(params.provider, requireParam(params.login)))
		.catch(toHttpError);
	redirectToCanonical(url, [params.provider, params.login], [ref.provider, ref.login]);

	const late = new LateUsage();
	const channel = fetchChannel(ref, createTranslator(locals.locale), late);
	const providers = optional(
		channel.then(({ user, provider }) => fetchChannelEmotes(user.id, provider, late)),
		[]
	);

	return {
		...ref,
		...(await critical(event, { channel })),
		...(await deferred(event, { providers })),
		usage: late.collect(channel, providers)
	};
};
