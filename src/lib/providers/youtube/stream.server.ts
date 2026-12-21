import type { CategoryInfo, StreamInfo } from '#lib/types/common.ts';
import type { ChatRef } from './samples.server';
import type { Video } from './videos.server';

import { parseCount, largest, ORIGIN, toDate } from './shared.server';
import { TAB_STREAMS, listVideos, aired } from './videos.server';
import { innertube, descend } from './innertube.server';
import { stringAt, field, list } from './json.server';
import { fetchLiveDetails } from './data-api.server';
import { exists } from '#lib/server/http.ts';
import { chatOf } from './samples.server';

export interface StreamLookup {
	stream: StreamInfo | null;
	chat: ChatRef | null;
	past: string[];
	/** Most recent aired stream */
	latest: Video | null;
}

export const noStream: StreamLookup = { stream: null, chat: null, past: [], latest: null };

function getCategory(watch: unknown): CategoryInfo | null {
	const toCategory = (
		name: unknown,
		path: unknown,
		boxArt: string | null
	): CategoryInfo | null =>
		typeof name === 'string' && name && typeof path === 'string'
			? { url: new URL(path, ORIGIN).href, name, boxArt }
			: null;

	for (const card of descend(watch, 'cardViewModel')) {
		if (card.accessibilityId !== 'gaming_hero_card') continue;

		const category = toCategory(
			stringAt(
				card,
				'bodyContent.heroCardBodyViewModel.bodyContent.linearLayoutViewModel.items.0.contentMetadataViewModel.metadataRows.0.metadataParts.0.text.content'
			),
			field(
				card,
				'rendererContext.commandContext.onTap.innertubeCommand.commandMetadata.webCommandMetadata.url'
			),
			largest(field(card, 'background.heroCardBackgroundViewModel.image.sources'))
		);
		if (category) return category;
	}

	for (const section of descend(
		field(watch, 'engagementPanels'),
		'videoAttributesSectionViewModel'
	)) {
		if (field(section, 'footerButton.buttonViewModel.iconName') !== 'GAMING_LOGO') continue;

		const game = field(section, 'videoAttributeViewModels.0.videoAttributeViewModel');
		const category = toCategory(
			field(game, 'title'),
			field(game, 'onTap.innertubeCommand.commandMetadata.webCommandMetadata.url'),
			largest(field(game, 'image.sources'))
		);
		if (category) return category;
	}

	for (const game of descend(field(watch, 'contents'), 'richMetadataRenderer')) {
		if (game?.style !== 'RICH_METADATA_RENDERER_STYLE_BOX_ART') continue;

		const category = toCategory(
			stringAt(game, 'title.simpleText') ?? stringAt(game, 'title.runs.0.text'),
			field(game, 'endpoint.commandMetadata.webCommandMetadata.url'),
			largest(field(game, 'thumbnail.thumbnails'))
		);
		if (category) return category;
	}

	return null;
}

async function streamPreview(videoId: string): Promise<string> {
	const frame = (quality: string): string =>
		`https://i.ytimg.com/vi/${videoId}/${quality}_live.jpg`;

	return (await exists(frame('maxresdefault'))) ? frame('maxresdefault') : frame('hqdefault');
}

export interface VideoDetails {
	category: CategoryInfo | null;
	/** When the stream ended or started, or when the video was published */
	streamedAt: Date | null;
}

/** Game and date of a video or past stream */
export async function videoDetails(videoId: string, hl?: string): Promise<VideoDetails> {
	const source = '[YouTube] Video';
	const [watch, player] = await Promise.all([
		innertube(source, 'next', { videoId }, { hl }).catch(() => null),
		innertube(source, 'player', { videoId }).catch(() => null)
	]);
	const format = field(player, 'microformat.playerMicroformatRenderer');

	return {
		category: getCategory(watch),
		streamedAt:
			toDate(stringAt(format, 'liveBroadcastDetails.endTimestamp')) ??
			toDate(stringAt(format, 'liveBroadcastDetails.startTimestamp')) ??
			toDate(stringAt(format, 'publishDate')) ??
			null
	};
}

export async function findStream(channelId: string, hl?: string): Promise<StreamLookup> {
	const source = '[YouTube] Stream';

	const videos = await listVideos(channelId, TAB_STREAMS, hl);
	const past = aired(videos);
	const latest = videos.find((video) => !video.live && !video.upcoming) ?? null;

	const videoId = videos.find((video) => video.live)?.id;
	if (!videoId) return { stream: null, chat: null, past, latest };

	const [watch, player, preview] = await Promise.all([
		innertube(source, 'next', { videoId }, { hl }),
		innertube(source, 'player', { videoId }).catch(() => null),
		streamPreview(videoId)
	]);

	const items = list(watch, 'contents.twoColumnWatchNextResults.results.results.contents');
	const info = items.map((item) => field(item, 'videoPrimaryInfoRenderer')).find(Boolean);
	const views = field(info, 'viewCount.videoViewCountRenderer');
	const chat = chatOf(watch);

	if (!field(views, 'isLive')) return { stream: null, chat, past, latest };

	const started: string | undefined = stringAt(
		player,
		'microformat.playerMicroformatRenderer.liveBroadcastDetails.startTimestamp'
	);
	const viewers =
		Number(field(views, 'originalViewCount')) ||
		parseCount(stringAt(views, 'viewCount.runs.0.text'));

	const details = started && viewers ? null : await fetchLiveDetails(videoId);

	return {
		stream: {
			title: list(info, 'title.runs')
				.map((run) => stringAt(run, 'text'))
				.join(''),
			language: '',
			isMature: false,
			createdAt: toDate(started) ?? details?.startedAt ?? null,
			viewers: viewers || details?.viewers || 0,
			preview,
			category: getCategory(watch)
		},
		chat,
		past,
		latest
	};
}
