import type { RequestHandler } from './$types';

import { badgeCard, emoteCard, paintCard, setCard } from '#lib/server/preview/pages.ts';
import { requireParam } from '#lib/server/params.ts';
import { limitVisitor } from '#lib/server/limit.ts';
import { toHttpError } from '#lib/server/load.ts';
import { error } from '@sveltejs/kit';

/** Preview of one item, `<id>.png`, or `<id>.gif` for paints and sets that move */
export const GET: RequestHandler = async (event) => {
	const { kind, provider, file } = event.params;
	const [, id, type] = file.match(/^(.+)\.(png|gif)$/) ?? error(404);
	if (type === 'gif' && kind !== 'paint' && kind !== 'set') error(404);

	try {
		await limitVisitor(event, 'previews');
		requireParam(id);

		switch (kind) {
			case 'paint':
				return await paintCard(provider, id, event.url.searchParams, type === 'gif');
			case 'set':
				return await setCard(type === 'gif', provider, id);
			case 'emote':
				return await emoteCard(provider, id);
			case 'badge':
				return await badgeCard(provider, id);
		}
	} catch (err) {
		toHttpError(err);
	}

	error(404);
};
