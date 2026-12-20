import type { RequestHandler } from './$types';

import { fetchAllGlobalBadges } from '#lib/server/badges/fetchGlobals.ts';
import { fetchAllGlobalEmotes } from '#lib/server/emotes/fetchGlobals.ts';
import { fetchAllGlobalPaints } from '#lib/server/paints/fetchPaints.ts';
import { createTranslator } from '#lib/server/i18n.ts';
import { publicText } from '#lib/server/response.ts';
import { defaultLocale } from '#lib/i18n/index.ts';
import { itemPath, absolute } from '#lib/seo.ts';
import { log } from '#lib/server/logger.ts';

interface Entry {
	path: string;
	image?: string;
}

const STATIC_PAGES = [
	'/',
	'/api',
	'/emote',
	'/emote/global',
	'/emote/search',
	'/badge/global',
	'/paint/global',
	'/channel/search'
];

const escapeXml = (text: string): string =>
	text
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&apos;');

async function settle<T>(label: string, task: Promise<T[]>): Promise<T[]> {
	try {
		return await task;
	} catch (err) {
		log.warn('Sitemap', `${label} could not be listed`, err);
		return [];
	}
}

function render(origin: string, entries: Entry[]): string {
	const seen = new Set<string>();
	const urls: string[] = [];

	for (const entry of entries) {
		const loc = `${origin}${entry.path}`;
		if (seen.has(loc)) continue;
		seen.add(loc);

		const image = entry.image
			? `\n\t\t<image:image><image:loc>${escapeXml(absolute(origin, entry.image))}</image:loc></image:image>`
			: '';

		urls.push(`\t<url>\n\t\t<loc>${escapeXml(loc)}</loc>${image}\n\t</url>`);
	}

	return [
		'<?xml version="1.0" encoding="UTF-8"?>',
		'<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">',
		...urls,
		'</urlset>',
		''
	].join('\n');
}

async function build(origin: string): Promise<string> {
	const [emotes, badges, paints] = await Promise.all([
		settle('Global emotes', fetchAllGlobalEmotes()),
		settle('Global badges', fetchAllGlobalBadges(createTranslator(defaultLocale))),
		settle('Global paints', fetchAllGlobalPaints())
	]);

	const entries: Entry[] = [
		...STATIC_PAGES.map((path) => ({ path })),
		...emotes.map((item) => ({ path: itemPath('emote', item), image: item.image })),
		...badges.map((item) => ({ path: itemPath('badge', item), image: item.image })),
		...paints.map(({ provider, id }) => ({
			path: `/paint/${encodeURIComponent(provider)}/${encodeURIComponent(id)}`
		}))
	];

	return render(origin, entries);
}

const REBUILD_AFTER = 10 * 60 * 1000;
const MAX_ORIGINS = 4;
const built = new Map<string, { at: number; xml: Promise<string> }>();

/** Crawlers fetch it in bursts, and it is large */
function sitemap(origin: string): Promise<string> {
	const known = built.get(origin);
	if (known && Date.now() - known.at < REBUILD_AFTER) return known.xml;

	const xml = build(origin);
	built.delete(origin);
	built.set(origin, { at: Date.now(), xml });
	if (built.size > MAX_ORIGINS) built.delete(built.keys().next().value as string);
	xml.catch(() => built.delete(origin));

	return xml;
}

export const GET: RequestHandler = async ({ url, request }) =>
	publicText(request, await sitemap(url.origin), 'application/xml; charset=utf-8', 3600);
