import type { PageServerLoad } from './$types';

import { searchEmotes } from '#lib/server/emotes/searchEmotes.ts';
import { getEmoteByLink } from '#lib/emotes/getEmoteByLink.ts';
import { isLink } from '#lib/channels/getChannelByLink.ts';
import { LateUsage } from '#lib/server/metadata/usage.ts';
import { parseEmoteSearch } from '#lib/emotes/search.ts';
import { searchParams } from '#lib/server/params.ts';
import { critical } from '#lib/server/load.ts';
import { redirect } from '@sveltejs/kit';

export const load: PageServerLoad = async (event) => {
	const options = parseEmoteSearch(searchParams(event.url));

	if (isLink(options.query)) {
		const emote = getEmoteByLink(options.query);
		if (emote) redirect(307, `/emote/${emote.provider}/${encodeURIComponent(emote.id)}`);
	}

	const late = new LateUsage();
	const result = searchEmotes(options, null, late);

	return {
		options,
		...(await critical(event, { result })),
		usage: late.collect(result)
	};
};
