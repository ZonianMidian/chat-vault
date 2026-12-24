import type { RequestHandler } from './$types';

import { cardFormat, itemCard } from '#lib/server/preview/pages.ts';
import { requireParam } from '#lib/server/params.ts';
import { limitVisitor } from '#lib/server/limit.ts';
import { toHttpError } from '#lib/server/load.ts';
import { error } from '@sveltejs/kit';

const kinds = ['emote', 'badge', 'channel', 'set'] as const;

/** Card of an item, `.gif` if it moves */
export const GET: RequestHandler = async (event) => {
	const { provider, file } = event.params;
	const kind = kinds.find((name) => name === event.params.kind) ?? error(404);
	const [, id, type] = file.match(/^(.+)\.(png|gif)$/) ?? error(404);

	try {
		await limitVisitor(event, 'previews');
		return await itemCard(
			cardFormat(type, event.url.searchParams),
			kind,
			provider,
			requireParam(id)
		);
	} catch (err) {
		toHttpError(err);
	}
};
