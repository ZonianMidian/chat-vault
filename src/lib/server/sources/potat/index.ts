import type { PotatChannelEmote, PotatProvider, PotatResponse, PotatBadge } from './types';
import type { UsageCounts } from '#lib/server/providers/types.ts';

import { ProviderError, request } from '#lib/server/http.ts';

const API = 'https://api.potat.app';

/** The largest page `/emotes/stats` accepts */
export const PAGE_SIZE = 300;
/** Channels can have thousands of rows, mostly long-removed emotes */
export const MAX_PAGES = 10;
const PARALLEL_PAGES = 4;

/** PotatBotat answers 400 or 404 when it has no data for an ID */
async function call<T>(source: string, url: URL): Promise<null | T[]> {
	let res: Response;
	try {
		res = await request(url);
	} catch {
		throw new ProviderError(source, 503);
	}

	const body = (await res.json().catch(() => null)) as null | PotatResponse<T>;

	if (res.status === 400 || res.status === 404) return null;
	if (!res.ok) throw new ProviderError(source, res.status);
	if (!Array.isArray(body?.data)) throw new ProviderError(source, 502);

	return body.data;
}

const toCount = (value: unknown): null | number => {
	const count = typeof value === 'string' ? Number(value) : value;
	return typeof count === 'number' && Number.isFinite(count) && count >= 0
		? Math.trunc(count)
		: null;
};

function addCounts(counts: UsageCounts, rows: PotatChannelEmote[]): void {
	for (const row of rows) {
		const count = toCount(row?.count);
		if (typeof row?.emote_id !== 'string' || !row.emote_id || count === null) continue;

		counts[row.emote_id] = (counts[row.emote_id] ?? 0) + count;
	}
}

export const encodeCursor = (offset: number): string =>
	Buffer.from(String(offset)).toString('base64');

/** Uses of one provider's emotes in a Twitch channel's chat, by emote ID */
export async function getChannelUsage(
	channelId: string,
	provider: PotatProvider
): Promise<UsageCounts> {
	const source = '[PotatBotat] Channel Usage';
	const counts: UsageCounts = {};

	const page = (offset: number) => {
		const url = new URL(`${API}/emotes/stats`);
		url.searchParams.set('id', channelId);
		url.searchParams.set('provider', provider);
		url.searchParams.set('limit', String(PAGE_SIZE));
		if (offset) url.searchParams.set('after', encodeCursor(offset));

		return call<PotatChannelEmote>(source, url);
	};

	// The cursor is a base64 offset, so the remaining pages can be fetched in parallel
	for (let offset = 0; offset < MAX_PAGES * PAGE_SIZE;) {
		const size = offset ? Math.min(PARALLEL_PAGES, MAX_PAGES - offset / PAGE_SIZE) : 1;
		const rows = await Promise.all(
			Array.from({ length: size }, (_, i) => page(offset + i * PAGE_SIZE))
		);

		for (const list of rows) addCounts(counts, list ?? []);
		if (rows.some((list) => !list || list.length < PAGE_SIZE)) break;

		offset += size * PAGE_SIZE;
	}

	return counts;
}

/** Chatters seen wearing each Twitch global badge, by `setId/version` */
export async function getBadgeUsage(): Promise<UsageCounts> {
	const rows = await call<PotatBadge>('[PotatBotat] Badges', new URL(`${API}/twitch/badges`));
	const counts: UsageCounts = {};

	for (const row of rows ?? []) {
		const count = toCount(row?.user_count);
		if (typeof row?.badge !== 'string' || row.version == null || count === null) continue;

		counts[`${row.badge}/${row.version}`] = count;
	}

	return counts;
}

/** The `usage.channel` capability for the provider PotatBotat calls `code` */
export const potatChannelUsage =
	(code: PotatProvider) =>
	(channelId: string): Promise<UsageCounts> =>
		getChannelUsage(channelId, code);
