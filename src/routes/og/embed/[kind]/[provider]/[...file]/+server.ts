import type { RequestHandler } from './$types';

import { itemKinds } from '#lib/server/preview/items.ts';
import { itemEmbed } from '#lib/server/preview/pages.ts';
import { createTranslator } from '#lib/server/i18n.ts';
import { requireParam } from '#lib/server/params.ts';
import { limitVisitor } from '#lib/server/limit.ts';
import { toHttpError } from '#lib/server/load.ts';
import { error } from '@sveltejs/kit';

/** Layout of the preview of an item on Discord, linked from its page */
export const GET: RequestHandler = async (event) => {
	const { params, url, locals } = event;
	const kind = itemKinds.find((name) => name === params.kind) ?? error(404);
	const [, id] = params.file.match(/^(.+)\.json$/) ?? error(404);

	try {
		await limitVisitor(event, 'previews');
		const embed = await itemEmbed([kind, params.provider, requireParam(id)], {
			i18n: createTranslator(locals.locale),
			origin: locals.origin,
			query: url.searchParams
		});

		return new Response(embed, {
			headers: {
				'Content-Type': 'application/json',
				'Cache-Control': 'public, max-age=1800',
				'X-Robots-Tag': 'noindex'
			}
		});
	} catch (err) {
		toHttpError(err);
	}
};
