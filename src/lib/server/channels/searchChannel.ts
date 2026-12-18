import type { ChannelSearchOptions, ChannelSearchResult } from '#lib/channels/search.ts';
import type { ProviderId } from '#lib/providers/index.ts';
import type { LivePage } from '../providers/types';
import type { User } from '#lib/types/common.ts';

import { encodeCursor, interleave, readCursor, relevance, collator } from '../search';
import { defaultChannelSearch, CHANNEL_PAGE_SIZE } from '#lib/channels/search.ts';
import { getTopChannels } from '../sources/lurkology';
import { RequestError } from '#lib/server/http.ts';
import { getServerProvider } from '../providers';
import { log } from '#lib/server/logger.ts';

/** Each platform's `liveChannels` cursor */
type TrendingCursor = Record<ProviderId, unknown>;

const FIRST_PAGE = 50;
const TOP_LIMIT = 50;

/** Only a platform's top results get a rank bonus */
const POSITION_SPAN = 20;

function sortChannels(channels: User[], sort: ChannelSearchOptions['sort']): User[] {
	if (sort === 'relevance') return channels;

	const direction = sort.endsWith('-desc') ? -1 : 1;
	const byName = (a: User, b: User) => collator.compare(a.username ?? '', b.username ?? '');

	return [...channels].sort((a, b) => {
		if (sort.startsWith('name')) return direction * byName(a, b);

		const known = Number(b.followers != null) - Number(a.followers != null);
		return known || direction * ((a.followers ?? 0) - (b.followers ?? 0)) || byName(a, b);
	});
}

const keyOf = (channel: User): string => `${channel.platform}:${channel.id ?? channel.username}`;

function unique(channels: User[]): User[] {
	const seen = new Set<string>();

	return channels.filter((channel) => {
		const key = keyOf(channel);
		if (seen.has(key)) return false;

		seen.add(key);
		return true;
	});
}

const byViewers = (a: User, b: User) => (b.viewers ?? 0) - (a.viewers ?? 0);

/** Keeps the cursors their platform accepts and drops the rest */
function decodeCursor(value: string): TrendingCursor {
	let parsed: Record<string, unknown> | null;
	try {
		parsed = readCursor(value) as Record<string, unknown> | null;
	} catch {
		throw new RequestError(400, 'status.400');
	}

	return Object.fromEntries(
		Object.entries(parsed ?? {}).filter(([platform, position]) =>
			getServerProvider(platform)?.liveChannels?.isCursor(position)
		)
	);
}

function livePage(
	platform: ProviderId,
	position: unknown,
	count: number
): Promise<LivePage<unknown>> {
	const live = getServerProvider(platform)?.liveChannels;
	return live ? live.page(position, count) : Promise.resolve({ channels: [], next: null });
}

async function trending(
	options: ChannelSearchOptions,
	after: string | null
): Promise<ChannelSearchResult> {
	const firstPage = after === null;
	const cursor: TrendingCursor = firstPage ? {} : decodeCursor(after);
	const platforms = firstPage
		? options.platforms
		: options.platforms.filter((name) => cursor[name] !== undefined);

	const count = firstPage
		? FIRST_PAGE
		: Math.ceil(CHANNEL_PAGE_SIZE / Math.max(1, platforms.length));

	const [results, top] = await Promise.all([
		Promise.allSettled(platforms.map((name) => livePage(name, cursor[name] ?? null, count))),
		firstPage
			? getTopChannels(TOP_LIMIT).catch((err) => {
					log.warn('Search', 'The weekly channel ranking is unavailable', err);
					return [] as User[];
				})
			: []
	]);

	const failed: ProviderId[] = [];
	const next: TrendingCursor = {};

	const lists = results.map((result, i) => {
		const name = platforms[i];

		if (result.status === 'rejected') {
			log.error('Search', `${name} live channels are unavailable`, result.reason);
			failed.push(name);
			const retry = firstPage ? getServerProvider(name)?.liveChannels?.retry : cursor[name];
			if (retry !== undefined) next[name] = retry;
			return [];
		}

		if (result.value.next != null) next[name] = result.value.next;

		const weekly = top.filter((channel) => channel.platform === name);
		return unique([...result.value.channels, ...weekly]).sort(byViewers);
	});

	const channels = interleave(lists);

	return {
		channels: sortChannels(channels, options.sort),
		failed: failed.filter((name) => !lists[platforms.indexOf(name)].length),
		next: encodeCursor(next)
	};
}

export async function searchChannels(
	search: Partial<ChannelSearchOptions> = {},
	after: string | null = null
): Promise<ChannelSearchResult> {
	const options = { ...defaultChannelSearch, ...search };
	const term = options.query.trim().toLowerCase();

	if (!term) return trending(options, after);

	const results = await Promise.allSettled(
		options.platforms.map(async (platform) => {
			const search = getServerProvider(platform)?.searchChannels;
			return search ? search(term) : [];
		})
	);

	const failed: ProviderId[] = [];
	const ranked = results
		.flatMap((result, i) => {
			if (result.status === 'fulfilled') {
				return result.value.map((channel, position) => ({
					channel,
					score: relevance(
						term,
						(channel.username ?? '').toLowerCase(),
						position,
						POSITION_SPAN
					)
				}));
			}

			log.error('Search', `${options.platforms[i]} channels are unavailable`, result.reason);
			failed.push(options.platforms[i]);
			return [];
		})
		.sort((a, b) => b.score - a.score)
		.map(({ channel }) => channel);

	return { channels: sortChannels(ranked, options.sort), failed, next: null };
}
