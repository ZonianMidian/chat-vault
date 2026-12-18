import type { Alternative } from './shared.server';
import type { User } from '#lib/types/common.ts';

import { ProviderError, requestJson } from '#lib/server/http.ts';
import { channelUrl, toDate } from './shared.server';
import { config } from '#lib/server/config.ts';
import { log } from '#lib/server/logger.ts';

const DATA_API = 'https://www.googleapis.com/youtube/v3';

type Thumbnails = Record<string, { url?: string } | undefined>;

interface DataApiList<T> {
	items?: T[];
}

interface DataApiChannel {
	id: string;
	snippet?: {
		title?: string;
		description?: string;
		customUrl?: string;
		publishedAt?: string;
		thumbnails?: Thumbnails;
	};
	statistics?: { subscriberCount?: string };
	brandingSettings?: { image?: { bannerExternalUrl?: string } };
}

interface DataApiSearchResult {
	snippet?: { channelId?: string; title?: string; thumbnails?: Thumbnails };
}

interface DataApiVideo {
	liveStreamingDetails?: { actualStartTime?: string; concurrentViewers?: string };
}

async function dataApi<T>(
	resource: string,
	query: Record<string, string>
): Promise<DataApiList<T>> {
	const url = new URL(`${DATA_API}/${resource}`);
	url.search = new URLSearchParams({ ...query, key: config.youtube.apiKey }).toString();

	const result = await requestJson<DataApiList<T>>('[YouTube] Data API', url);
	if (!Array.isArray(result?.items)) throw new ProviderError('[YouTube] Data API', 502);
	return result;
}

const thumbnail = (thumbnails: Thumbnails | undefined): string =>
	thumbnails?.high?.url ?? thumbnails?.medium?.url ?? thumbnails?.default?.url ?? '';

export const official: Alternative = {
	name: 'Data API',

	async resolveId(name) {
		const ask = async (query: Record<string, string>): Promise<string | null> =>
			(await dataApi<DataApiChannel>('channels', { part: 'id', ...query })).items?.[0]?.id ??
			null;

		if (name.startsWith('@')) return ask({ forHandle: name });

		const [byHandle, byUsername] = await Promise.all([
			ask({ forHandle: `@${name}` }),
			ask({ forUsername: name })
		]);
		return byHandle ?? byUsername;
	},

	async channel(channelId) {
		const { items } = await dataApi<DataApiChannel>('channels', {
			part: 'snippet,statistics,brandingSettings',
			id: channelId
		});

		const channel = items?.[0];
		const name = channel?.snippet?.title;
		if (!channel?.snippet || !name || !channel.id) return null;

		const { snippet, statistics, brandingSettings } = channel;
		const banner = brandingSettings?.image?.bannerExternalUrl;

		return {
			id: channel.id,
			name,
			description: snippet.description?.trim() || null,
			source: snippet.customUrl
				? `https://youtube.com/${snippet.customUrl}`
				: channelUrl(channel.id),
			avatar: thumbnail(snippet.thumbnails),
			banner: banner
				? `${banner}=w2120-fcrop64=1,00005a57ffffa5a8-k-c0xffffffff-no-nd-rj`
				: null,
			followers: Number(statistics?.subscriberCount) || 0,
			createdAt: toDate(snippet.publishedAt),
			verified: false
		};
	},

	async search(query, limit) {
		const { items } = await dataApi<DataApiSearchResult>('search', {
			part: 'snippet',
			type: 'channel',
			q: query,
			maxResults: String(Math.min(limit, 50))
		});

		return (items ?? []).flatMap(({ snippet }): User[] => {
			if (!snippet?.channelId || !snippet.title) return [];

			return [
				{
					id: snippet.channelId,
					username: snippet.title,
					avatar: thumbnail(snippet.thumbnails) || undefined,
					source: channelUrl(snippet.channelId),
					platform: 'youtube'
				}
			];
		});
	}
};

interface LiveDetails {
	startedAt: Date | null;
	viewers: number | null;
}

export async function fetchLiveDetails(videoId: string): Promise<LiveDetails | null> {
	if (!config.youtube.apiKey) return null;

	try {
		const { items } = await dataApi<DataApiVideo>('videos', {
			part: 'liveStreamingDetails',
			id: videoId
		});

		const details = items?.[0]?.liveStreamingDetails;
		if (!details) return null;

		return {
			startedAt: toDate(details.actualStartTime),
			viewers: details.concurrentViewers ? Number(details.concurrentViewers) : null
		};
	} catch (err) {
		log.warn('YouTube', `Data API could not provide the details of the stream ${videoId}`, err);
		return null;
	}
}
