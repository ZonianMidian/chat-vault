import { stringAt, field, list } from './json.server';
import { innertube } from './innertube.server';
import { log } from '#lib/server/logger.ts';
import { largest } from './shared.server';

export const TAB_VIDEOS = 'EgZ2aWRlb3PyBgQKAjoA';

export const TAB_STREAMS = 'EgdzdHJlYW1z8gYECgJ6AA%3D%3D';

export interface Video {
	id: string;
	title: string | null;
	thumbnail: string | null;
	live: boolean;
	upcoming: boolean;
}

export async function listVideos(channelId: string, tab: string): Promise<Video[]> {
	const data = await innertube('[YouTube] Videos', 'browse', {
		browseId: channelId,
		params: tab
	});

	const tabs = list(data, 'contents.twoColumnBrowseResultsRenderer.tabs');
	const selected = tabs.find((item) => field(item, 'tabRenderer.selected'));
	const items = list(selected, 'tabRenderer.content.richGridRenderer.contents');
	return items.flatMap((item): Video[] => {
		const content = field(item, 'richItemRenderer.content');
		const lockup = field(content, 'lockupViewModel');
		const video = field(content, 'videoRenderer');
		const id = stringAt(lockup, 'contentId') ?? stringAt(video, 'videoId');
		if (typeof id !== 'string' || !/^[\w-]{11}$/.test(id)) return [];

		const text = JSON.stringify(content);

		return [
			{
				id,
				title:
					stringAt(lockup, 'metadata.lockupMetadataViewModel.title.content') ??
					stringAt(video, 'title.runs.0.text') ??
					null,
				thumbnail:
					largest(
						field(lockup, 'contentImage.thumbnailViewModel.image.sources') ??
							field(video, 'thumbnail.thumbnails')
					)?.split('?')[0] ?? null,
				live: /BADGE_STYLE_LIVE|"style":"LIVE"/.test(text),
				upcoming:
					/"upcomingEventData"|"(?:text|content)":"(?:Upcoming|Scheduled|Premieres)/i.test(
						text
					)
			}
		];
	});
}

export const aired = (videos: Video[]): string[] =>
	videos.filter((video) => !video.live && !video.upcoming).map(({ id }) => id);

export const listUploads = (channelId: string): Promise<Video[]> =>
	listVideos(channelId, TAB_VIDEOS).catch((err): Video[] => {
		log.debug('YouTube', `Could not list the videos of ${channelId}`, err);
		return [];
	});
