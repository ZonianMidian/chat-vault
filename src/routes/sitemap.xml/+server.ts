import type { RequestHandler } from './$types';

import { sitemapEntries, renderSitemap } from '#lib/server/sitemap.ts';
import { publicText } from '#lib/server/response.ts';

const REBUILD_AFTER = 10 * 60 * 1000;
const MAX_ORIGINS = 4;
const built = new Map<string, { at: number; xml: Promise<string> }>();

/** Crawlers fetch it in bursts, and it is large */
function sitemap(origin: string): Promise<string> {
	const known = built.get(origin);
	if (known && Date.now() - known.at < REBUILD_AFTER) return known.xml;

	const xml = sitemapEntries().then((entries) => renderSitemap(origin, entries));
	built.delete(origin);
	built.set(origin, { at: Date.now(), xml });
	if (built.size > MAX_ORIGINS) built.delete(built.keys().next().value as string);
	xml.catch(() => built.delete(origin));

	return xml;
}

export const GET: RequestHandler = async ({ locals, request }) =>
	publicText(request, await sitemap(locals.origin), 'application/xml; charset=utf-8', 3600);
