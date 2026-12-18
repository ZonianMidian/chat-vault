import type { LiveChannels } from '#lib/server/providers/types.ts';
import type { SearchEmote } from '#lib/emotes/search.ts';
import type { User } from '#lib/types/common.ts';

import { ProviderError, requestJson } from '#lib/server/http.ts';
import { policies, cached } from '#lib/server/cache.ts';
import { searchProviders } from '#lib/emotes/search.ts';
import { getProvider } from '#lib/providers/index.ts';
import { compareName } from '#lib/utils/index.ts';

interface LurkologyEmote {
	provider: string;
	id: string;
	name: string;
	url: string;
	uses: number;
}

interface LurkologyTop {
	byProvider?: Partial<Record<string, LurkologyEmote[]>>;
	trending?: LurkologyEmote[];
}

export interface TopEmotes {
	trending: SearchEmote[];
	/** By the provider IDs of `searchProviders`, which Lurkology shares */
	byProvider: Record<string, SearchEmote[]>;
}

function transform(list: LurkologyEmote[] | undefined): SearchEmote[] {
	return (list ?? []).flatMap((emote) => {
		const image = searchProviders.includes(emote.provider)
			? getProvider(emote.provider)?.emoteImage
			: undefined;
		if (!image || !emote.id || !emote.name) return [];

		return {
			id: emote.id,
			name: emote.name,
			image: image(emote.id),
			owner: null,
			provider: emote.provider,
			// Uses in the last 7 days across the chats Lurkology tracks
			uses: typeof emote.uses === 'number' ? emote.uses : undefined
		};
	});
}

async function fetchTopEmotes(): Promise<TopEmotes> {
	const source = '[Lurkology] Top Emotes';
	const data = await requestJson<LurkologyTop>(
		source,
		'https://api.lurkology.com/v1/emotes/top?period=7d'
	);

	if (!data?.byProvider && !data?.trending) {
		throw new ProviderError(source, 502);
	}

	return {
		trending: transform(data.trending),
		byProvider: Object.fromEntries(
			searchProviders.map((provider) => [provider, transform(data.byProvider?.[provider])])
		)
	};
}

interface LurkologyChannel {
	platform: string;
	id: string;
	login: string;
	displayName: string;
	avatarUrl: string | null;
}

function toUser(channel: LurkologyChannel, extra: Partial<User> = {}): User | null {
	const url = getProvider(channel.platform)?.channel?.url;
	if (!url || !channel.login) return null;

	return {
		id: channel.id,
		username: compareName(channel.login, channel.displayName),
		avatar: channel.avatarUrl ?? undefined,
		platform: channel.platform as User['platform'],
		source: url(channel.login),
		...extra
	};
}

const LIVE_PAGE_LIMIT = 100;

export interface LivePage {
	channels: User[];
	next: number | null;
}

export async function getLiveChannels(
	platform: string,
	limit: number,
	offset = 0
): Promise<LivePage> {
	const source = '[Lurkology] Live Channels';
	const url = new URL('https://api.lurkology.com/v1/live');
	url.search = new URLSearchParams({
		platform,
		limit: String(Math.min(limit, LIVE_PAGE_LIMIT)),
		offset: String(offset)
	}).toString();

	const data = await requestJson<{
		streams?: { channel: LurkologyChannel; viewers: number }[];
		nextOffset?: number | null;
	}>(source, url);
	if (!Array.isArray(data?.streams)) throw new ProviderError(source, 502);

	return {
		channels: data.streams.flatMap(({ channel, viewers }) => {
			const user = toUser(channel, { viewers });
			return user ? [user] : [];
		}),
		next: data.streams.length && data.nextOffset ? data.nextOffset : null
	};
}

export const lurkologyLive = (platform: string): LiveChannels<number> => ({
	page: (offset, count) => getLiveChannels(platform, count, offset ?? 0),
	isCursor: (value): value is number => Number.isInteger(value),
	retry: 0
});

async function fetchTopChannels(limit: number): Promise<User[]> {
	const source = '[Lurkology] Top Channels';
	const url = new URL('https://api.lurkology.com/v1/rankings/channels');
	url.search = new URLSearchParams({
		period: '7d',
		metric: 'hoursWatched',
		limit: String(limit)
	}).toString();

	const data = await requestJson<{ rows?: { channel: LurkologyChannel; avgViewers?: number }[] }>(
		source,
		url
	);
	if (!Array.isArray(data?.rows)) throw new ProviderError(source, 502);

	return data.rows.flatMap(({ channel, avgViewers }) => {
		const user = toUser(channel, { viewers: avgViewers ? Math.round(avgViewers) : null });
		return user ? [user] : [];
	});
}

export const getTopEmotes = (): Promise<TopEmotes> =>
	cached('source:lurkology:top-emotes', policies.trending, fetchTopEmotes);

export const getTopChannels = (limit: number): Promise<User[]> =>
	cached(`source:lurkology:top-channels:${limit}`, policies.trending, () =>
		fetchTopChannels(limit)
	);
