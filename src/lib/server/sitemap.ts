import { fetchAllSpecialEmotes } from './emotes/fetchSpecials';
import { fetchAllGlobalBadges } from './badges/fetchGlobals';
import { fetchAllGlobalEmotes } from './emotes/fetchGlobals';
import { fetchAllGlobalPaints } from './paints/fetchPaints';
import { defaultLocale } from '#lib/i18n/index.ts';
import { itemPath, absolute } from '#lib/seo.ts';
import { escapeHtml } from '#lib/utils/text.ts';
import { createTranslator } from './i18n';
import { log } from './logger';

export interface SitemapEntry {
	path: string;
	image?: string;
	/** `YYYY-MM-DD` */
	lastmod?: string;
}

async function settle<T>(label: string, task: Promise<T[]>): Promise<T[]> {
	try {
		return await task;
	} catch (err) {
		log.warn('Sitemap', `${label} could not be listed`, err);
		return [];
	}
}

function toLastmod(value: string | null | undefined): string | undefined {
	const time = value ? new Date(value).getTime() : NaN;
	return time <= Date.now() ? new Date(time).toISOString().slice(0, 10) : undefined;
}

/** A list changes when its newest item is added */
const newest = (entries: SitemapEntry[]): string | undefined =>
	entries.reduce<string | undefined>(
		(latest, { lastmod }) => (lastmod && (!latest || lastmod > latest) ? lastmod : latest),
		undefined
	);

/** Canonical, indexable pages only: never a redirect or a page that asks not to be indexed */
export async function sitemapEntries(): Promise<SitemapEntry[]> {
	const [emotes, specials, badges, paints] = await Promise.all([
		settle('Global emotes', fetchAllGlobalEmotes()),
		settle('Special emotes', fetchAllSpecialEmotes()),
		settle('Global badges', fetchAllGlobalBadges(createTranslator(defaultLocale))),
		settle('Global paints', fetchAllGlobalPaints())
	]);

	const [emotePages, specialPages] = [emotes, specials].map((list) =>
		list.map((item) => ({
			path: itemPath('emote', item),
			image: item.image,
			lastmod: toLastmod(item.createdAt)
		}))
	);
	const badgePages = badges.map((item) => ({
		path: itemPath('badge', item),
		image: item.image,
		lastmod: toLastmod(item.createdAt)
	}));
	const paintPages = paints.map((item) => ({
		path: `/paint/${encodeURIComponent(item.provider)}/${encodeURIComponent(item.id)}`,
		lastmod: toLastmod(item.createdAt)
	}));

	const entries: SitemapEntry[] = [
		{ path: '/' },
		{ path: '/api' },
		{ path: '/emote' },
		{ path: '/emote/global', lastmod: newest(emotePages) },
		{ path: '/emote/special', lastmod: newest(specialPages) },
		{ path: '/emote/search' },
		{ path: '/badge/global', lastmod: newest(badgePages) },
		{ path: '/paint/global', lastmod: newest(paintPages) },
		{ path: '/channel/search' },
		...emotePages,
		...specialPages,
		...badgePages,
		...paintPages
	];

	return [...new Map(entries.map((entry) => [entry.path, entry])).values()];
}

export function renderSitemap(origin: string, entries: SitemapEntry[]): string {
	const urls = entries.map(({ path, image, lastmod }) =>
		[
			'\t<url>',
			`\t\t<loc>${escapeHtml(origin + path)}</loc>`,
			lastmod && `\t\t<lastmod>${lastmod}</lastmod>`,
			image &&
				`\t\t<image:image><image:loc>${escapeHtml(absolute(origin, image))}</image:loc></image:image>`,
			'\t</url>'
		]
			.filter(Boolean)
			.join('\n')
	);

	return [
		'<?xml version="1.0" encoding="UTF-8"?>',
		'<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">',
		...urls,
		'</urlset>',
		''
	].join('\n');
}
