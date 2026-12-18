import type { User } from '#lib/types/common.ts';

import { CHANNEL_ID, channelUrl, largest, ORIGIN } from './shared.server';
import { innertube, descend, CLIENT } from './innertube.server';
import { stringAt, textOf, field, list } from './json.server';
import { askAlternatives } from './alternatives.server';
import { ProviderError } from '#lib/server/http.ts';

const SEARCH_CHANNELS = 'EgIQAg==';

const LIVE_DESTINATION = 'UC4R8DWoMoI7CAwX8_LjQHig';

function countFrom(text: string | undefined): number | null {
	const match = text?.replace(/,/g, '').match(/(\d+(?:\.\d+)?)\s*([KMB])?/i);
	if (!match) return null;

	const scale = { K: 1e3, M: 1e6, B: 1e9 }[match[2]?.toUpperCase() ?? ''] ?? 1;
	return Math.round(Number(match[1]) * scale);
}

const LIVE_NOW_GRID = 'EgdsaXZldGFikgEDCKEK';

const MAX_CONTINUATIONS = 3;

export interface YouTubeLiveCursor {
	token: string;
	visitor: string;
}

interface YouTubeLivePage {
	channels: User[];
	next: YouTubeLiveCursor | null;
}

function liveContinuation(data: unknown, previous?: string): YouTubeLiveCursor | null {
	const [command] = descend(data, 'continuationCommand');
	const token = command?.token;
	const visitor = stringAt(data, 'responseContext.visitorData') ?? previous;

	return typeof token === 'string' && typeof visitor === 'string' ? { token, visitor } : null;
}

export async function getYouTubeLiveChannels(
	cursor: YouTubeLiveCursor | null = null,
	minimum = 0
): Promise<YouTubeLivePage> {
	const source = '[YouTube] Live Channels';

	if (!cursor) {
		const pages = await Promise.all([
			innertube(source, 'browse', { browseId: LIVE_DESTINATION, params: LIVE_NOW_GRID }),
			innertube(source, 'browse', { browseId: LIVE_DESTINATION }).catch(() => null)
		]);

		const channels = new Map<string, User>();
		for (const page of pages) addLiveChannels(page, channels);
		return { channels: byViewers(channels), next: liveContinuation(pages[0]) };
	}

	const channels = new Map<string, User>();
	let next: YouTubeLiveCursor | null = cursor;

	for (let i = 0; i < MAX_CONTINUATIONS && next; i++) {
		const page: Record<string, unknown> = await innertube(source, 'browse', {
			context: { client: { ...CLIENT, visitorData: next.visitor } },
			continuation: next.token
		});

		addLiveChannels(page, channels);
		next = liveContinuation(page, next.visitor);

		if (channels.size >= minimum) break;
	}

	return { channels: byViewers(channels), next };
}

function byViewers(channels: Map<string, User>): User[] {
	return [...channels.values()].sort((a, b) => (b.viewers ?? 0) - (a.viewers ?? 0));
}
function addLiveChannels(page: unknown, channels: Map<string, User>): void {
	for (const video of descend(page, 'videoRenderer')) {
		const run = field(video.ownerText ?? video.longBylineText, 'runs.0');
		const id = stringAt(run, 'navigationEndpoint.browseEndpoint.browseId');
		const username = stringAt(run, 'text');
		const watching = textOf(video.viewCountText);

		if (
			!username ||
			!id ||
			!CHANNEL_ID.test(id) ||
			channels.has(id) ||
			!/watching/i.test(watching ?? '')
		) {
			continue;
		}

		channels.set(id, {
			id,
			username,
			avatar:
				largest(
					field(
						video,
						'channelThumbnailSupportedRenderers.channelThumbnailWithLinkRenderer.thumbnail.thumbnails'
					)
				) ?? undefined,
			source: channelUrl(id),
			platform: 'youtube',
			viewers: countFrom(watching)
		});
	}
}

export async function searchYouTubeChannel(search: string, limit = 20): Promise<User[]> {
	try {
		const data = await innertube('[YouTube] Channels', 'search', {
			query: search,
			params: SEARCH_CHANNELS
		});

		const sections = field(
			data,
			'contents.twoColumnSearchResultsRenderer.primaryContents.sectionListRenderer.contents'
		);
		if (!Array.isArray(sections)) throw new ProviderError('[YouTube] Channels', 502);
		const users: User[] = [];
		for (const section of sections) {
			for (const item of list(section, 'itemSectionRenderer.contents')) {
				const channel = field(item, 'channelRenderer');
				const id = stringAt(channel, 'channelId');
				const username = stringAt(channel, 'title.simpleText');
				if (!id || !username) continue;
				const counts = [
					textOf(field(channel, 'subscriberCountText')),
					textOf(field(channel, 'videoCountText'))
				];
				users.push({
					id,
					username,
					avatar: largest(field(channel, 'thumbnail.thumbnails')) ?? undefined,
					source: channelUrl(id),
					platform: 'youtube',
					followers: countFrom(counts.find((text) => /subscriber/i.test(text ?? '')))
				});
				if (users.length >= limit) return users;
			}
		}
		return users;
	} catch (err) {
		const results = await askAlternatives(`the channels matching "${search}"`, (api) =>
			api.search(search, limit)
		);
		if (results) return results;

		throw err;
	}
}

export async function resolveYouTubeChannelId(channel: string): Promise<string> {
	if (CHANNEL_ID.test(channel)) return channel;

	const source = '[YouTube] Channel';
	const name = encodeURIComponent(channel.replace(/^@/, ''));

	const paths = channel.startsWith('@')
		? [`@${name}`]
		: [`@${name}`, `c/${name}`, `user/${name}`];

	const answers = await Promise.all(
		paths.map((path) =>
			innertube(source, 'navigation/resolve_url', { url: `${ORIGIN}/${path}` }).catch(
				() => null
			)
		)
	);

	for (const data of answers) {
		const id = stringAt(data, 'endpoint.browseEndpoint.browseId');
		if (typeof id === 'string' && CHANNEL_ID.test(id)) return id;
	}

	const id = await askAlternatives(`the id of ${channel}`, (api) => api.resolveId(channel));
	if (id && CHANNEL_ID.test(id)) return id;

	throw new ProviderError(source, 404);
}
