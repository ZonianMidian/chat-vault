import type { RequestHandler } from './$types';

import {
	cardFormat,
	emotesRow,
	badgeCard,
	emoteCard,
	paintCard
} from '#lib/server/preview/pages.ts';
import { requireParam } from '#lib/server/params.ts';
import { limitVisitor } from '#lib/server/limit.ts';
import { toHttpError } from '#lib/server/load.ts';
import { error } from '@sveltejs/kit';

const moving = ['paint', 'channel', 'set'];

/** Images of one item, `<id>.png`, or `<id>.gif` for the kinds that may move */
export const GET: RequestHandler = async (event) => {
	const { kind, provider, file } = event.params;
	const query = event.url.searchParams;
	const [, id, type] = file.match(/^(.+)\.(png|gif)$/) ?? error(404);
	if (type === 'gif' && !moving.includes(kind)) error(404);

	try {
		await limitVisitor(event, 'previews');
		requireParam(id);

		switch (kind) {
			case 'paint':
				return await paintCard(provider, id, query, cardFormat(type, query));
			case 'channel':
			case 'set':
				return await emotesRow(type === 'gif', kind, provider, id);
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
