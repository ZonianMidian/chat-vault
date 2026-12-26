import type { PotatChannelEmote, PotatProvider, PotatResponse, PotatBadge } from './types';
import type { UsageCounts, UsagePage } from '#lib/utils/usage.ts';

import { ProviderError, request } from '#lib/server/http.ts';

const API = 'https://api.potat.app';

/** The largest page `/emotes/stats` accepts */
export const PAGE_SIZE = 300;

/** PotatBotat answers 400 or 404 when it has no data for an ID */
async function call<T>(source: string, url: URL): Promise<null | { rows: T[]; more: boolean }> {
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

	return { rows: body.data, more: body.pagination?.hasNextPage === true };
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

/** The cursor is the offset of the next row */
export const encodeCursor = (offset: number): string =>
	Buffer.from(String(offset)).toString('base64');

/** Uses of one provider's emotes in a Twitch channel's chat, by emote ID */
async function getChannelUsage(
	channelId: string,
	provider: PotatProvider,
	page: number
): Promise<UsagePage> {
	const url = new URL(`${API}/emotes/stats`);
	url.searchParams.set('id', channelId);
	url.searchParams.set('provider', provider);
	url.searchParams.set('limit', String(PAGE_SIZE));
	if (page > 1) url.searchParams.set('after', encodeCursor((page - 1) * PAGE_SIZE));

	const result = await call<PotatChannelEmote>('[PotatBotat] Channel Usage', url);
	const counts: UsageCounts = {};
	addCounts(counts, result?.rows ?? []);

	return { counts, more: !!result?.more };
}

/** Chatters seen wearing each Twitch global badge, by `setId/version` */
export async function getBadgeUsage(): Promise<UsageCounts> {
	const result = await call<PotatBadge>('[PotatBotat] Badges', new URL(`${API}/twitch/badges`));
	const counts: UsageCounts = {};

	for (const row of result?.rows ?? []) {
		const count = toCount(row?.user_count);
		if (typeof row?.badge !== 'string' || row.version == null || count === null) continue;

		counts[`${row.badge}/${row.version}`] = count;
	}

	return counts;
}

/** The `usage.channel` capability for the provider PotatBotat calls `code` */
export const potatChannelUsage =
	(code: PotatProvider) =>
	(channelId: string, page: number): Promise<UsagePage> =>
		getChannelUsage(channelId, code, page);
