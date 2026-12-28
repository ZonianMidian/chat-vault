import type { Revalidation } from './cache';

import { configuredOrigin } from './origin';
import { sitemapEntries } from './sitemap';
import { getRedis } from './redis';
import { requestOk } from './http';
import { config } from './config';
import { log } from './logger';

/** Shared by Bing, Yandex, Seznam, Naver and others, one submission reaches them all */
const ENDPOINT = 'https://api.indexnow.org/indexnow';
/** The rest waits for the next run */
const MAX_PER_RUN = 10;
const REDIS_KEY = 'indexnow:submitted';

const KEY_FORMAT = /^[\w-]{8,128}$/;

/** `null` when IndexNow is off */
export const indexNowKey = (): string | null =>
	KEY_FORMAT.test(config.indexNow.key) ? config.indexNow.key : null;

let memory: globalThis.Set<string> | null = null;

/** Paths already submitted, `null` when nothing tells which ones are new */
async function readSubmitted(): Promise<globalThis.Set<string> | null> {
	const redis = getRedis();
	return redis ? new Set(await redis.smembers(REDIS_KEY)) : memory;
}

async function remember(paths: string[]): Promise<void> {
	memory = new Set([...(memory ?? []), ...paths]);
	await getRedis()?.sadd(REDIS_KEY, ...paths);
}

/**
 * Tells search engines about sitemap pages they were not told about yet, one by one: Bing asks not to
 * send them in batches. The pages found with nothing remembered count as known, since the sitemap
 * already lists them all
 */
export async function submitNewPages(): Promise<Revalidation> {
	const key = indexNowKey();
	const origin = configuredOrigin();
	if (!key || !origin) return 'skipped';

	const paths = (await sitemapEntries()).map(({ path }) => path);
	const submitted = await readSubmitted();
	if (!submitted?.size) {
		await remember(paths);
		return 'skipped';
	}

	const fresh = paths.filter((path) => !submitted.has(path)).slice(0, MAX_PER_RUN);
	if (!fresh.length) return 'fresh';

	for (const path of fresh) {
		const query = new URLSearchParams({
			url: origin + path,
			key,
			keyLocation: `${origin}/${key}.txt`
		});
		await requestOk('IndexNow', `${ENDPOINT}?${query}`);
		await remember([path]);
	}
	log.info('IndexNow', `Submitted ${fresh.length} pages`);

	return 'refreshed';
}

/** Says once why a key that was set does nothing */
export function checkIndexNow(): void {
	if (!config.indexNow.key) return;
	if (!indexNowKey()) {
		log.warn('IndexNow', '"indexNow.key" needs 8 to 128 letters, digits or dashes');
	} else if (!configuredOrigin()) {
		log.warn('IndexNow', '"indexNow.key" needs "server.origin" to build the page URLs');
	}
}
