import type { RequestHandler } from './$types';

import { chatCard } from '#lib/server/preview/pages.ts';
import { requireParam } from '#lib/server/params.ts';
import { limitVisitor } from '#lib/server/limit.ts';
import { toHttpError } from '#lib/server/load.ts';
import { error } from '@sveltejs/kit';

const kinds = ['emote', 'badge', 'channel'] as const;

/** How an item looks in a chat, `.gif` if it moves */
export const GET: RequestHandler = async (event) => {
	const { provider, file } = event.params;
	const kind = kinds.find((name) => name === event.params.kind) ?? error(404);
	const [, id, type] = file.match(/^(.+)\.(png|gif)$/) ?? error(404);

	try {
		await limitVisitor(event, 'previews');
		return await chatCard(type === 'gif', kind, provider, requireParam(id));
	} catch (err) {
		toHttpError(err);
	}
};
