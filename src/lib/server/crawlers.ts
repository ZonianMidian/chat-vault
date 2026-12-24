import type { RequestEvent } from '@sveltejs/kit';
import type { LinkPreview } from '#lib/seo.ts';

/** Search and answer engines. Link previews are left out: they read the metadata and give up early */
const CRAWLERS =
	/googlebot|google-inspectiontool|googleother|storebot-google|bingbot|bingpreview|msnbot|applebot|duckduckbot|duckassistbot|yandex(?:bot|images|render)|baiduspider|qwantbot|seznambot|petalbot|slurp|gptbot|oai-searchbot|chatgpt-user|claudebot|claude-searchbot|claude-user|perplexitybot/i;

export const isCrawler = (request: Request): boolean => CRAWLERS.test(agentOf(request));

const DISCORD = /discordbot/i;
const CHATTERINO = /chatterino/i;
/** They show the first frame at most, and some reject files as big as a GIF */
const STILL_PREVIEWS = /whatsapp|facebookexternalhit|facebot|linkedinbot/i;
/** Chats and social networks that read the metadata of a shared link */
const PREVIEWS =
	/discordbot|twitterbot|facebookexternalhit|facebot|telegrambot|whatsapp|slackbot|linkedinbot|redditbot|mastodon|bluesky|cardyb|skypeuripreview|link-resolver|chatterino/i;

const agentOf = (request: Request): string => request.headers.get('user-agent') ?? '';

/** Images accepted by the site that asks for the preview of a link */
export function linkPreview(request: Request): LinkPreview | null {
	const agent = agentOf(request);
	if (DISCORD.test(agent)) return 'moving';
	if (CHATTERINO.test(agent)) return 'small';
	return STILL_PREVIEWS.test(agent) ? 'still' : null;
}

/** ms a crawler waits for the secondary content of a page */
const CRAWLER_DEADLINE = 6000;
/** Link previews give up early */
const PREVIEW_DEADLINE = 2000;

type Deferred<T> = { [K in keyof T]: T[K] | Awaited<T[K]> };

/**
 * Secondary content, streamed to visitors after the page. Crawlers get the same content inside the
 * HTML, because many of them never run the script that would add it. The tasks must not reject
 */
export async function deferred<T extends Record<string, Promise<unknown>>>(
	event: Pick<RequestEvent, 'isDataRequest' | 'request'>,
	work: T,
	/** What link previews wait for, the metadata uses it */
	previewed: (keyof T)[] = []
): Promise<Deferred<T>> {
	const crawler = isCrawler(event.request);
	const preview = previewed.length > 0 && PREVIEWS.test(agentOf(event.request));
	if (event.isDataRequest || (!crawler && !preview)) return work;

	let timer: ReturnType<typeof setTimeout> | undefined;
	const timeout = new Promise<null>((resolve) => {
		timer = setTimeout(() => resolve(null), crawler ? CRAWLER_DEADLINE : PREVIEW_DEADLINE);
	});

	const settled = await Promise.all(
		Object.entries(work).map(async ([key, task]) => {
			if (!crawler && !previewed.includes(key)) return [key, task] as const;
			const done = await Promise.race([task.then((value) => ({ value })), timeout]);
			// Still a promise if it was too slow, so it is streamed like for everyone else
			return [key, done ? done.value : task] as const;
		})
	);
	clearTimeout(timer);

	return Object.fromEntries(settled) as Deferred<T>;
}
