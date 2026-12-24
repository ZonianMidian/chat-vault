import type { RequestHandler } from './$types';

import { sectionCard, cardFormat, sections } from '#lib/server/preview/pages.ts';
import { limitVisitor } from '#lib/server/limit.ts';
import { toHttpError } from '#lib/server/load.ts';
import { error } from '@sveltejs/kit';

/** Cards of the pages without an image of their own */
export const GET: RequestHandler = async (event) => {
	const { type } = event.params;
	if (type !== 'png' && type !== 'gif') error(404);
	const name = sections.find((section) => section === event.params.name) ?? error(404);

	try {
		await limitVisitor(event, 'previews');
		return await sectionCard(name, cardFormat(type, event.url.searchParams));
	} catch (err) {
		toHttpError(err);
	}
};
