import type { ChannelBasics } from './shared.server';
import type { Socials } from '#lib/types/common.ts';

import { channelUrl, parseCount, largest, toDate } from './shared.server';
import { askAlternatives, alternatives } from './alternatives.server';
import { innertube, descend } from './innertube.server';
import { stringAt, field, list } from './json.server';
import { ProviderError } from '#lib/server/http.ts';
import { getFavicon } from '#lib/utils/index.ts';
import { log } from '#lib/server/logger.ts';

export interface ChannelPage {
	basics: ChannelBasics;
	socials: Socials[];
}

function toSocials(links: unknown[] | undefined): Socials[] {
	return (links ?? []).flatMap((item): Socials[] => {
		const link = field(item, 'channelExternalLinkViewModel');
		const shown: string | undefined = stringAt(link, 'link.content');
		if (!shown) return [];

		try {
			const redirect: string | undefined = stringAt(
				link,
				'link.commandRuns.0.onTap.innertubeCommand.urlEndpoint.url'
			);
			const target = redirect ? new URL(redirect).searchParams.get('q') : null;

			const { url, icon } = getFavicon(target ?? shown);

			return [
				{
					url,
					icon,
					name: new URL(url).hostname,
					title: stringAt(link, 'title.content') || shown
				}
			];
		} catch {
			return [];
		}
	});
}

function parseJoined(text: string | undefined): Date | null {
	const day = text?.match(/[A-Z][a-z]{2} \d{1,2}, \d{4}/)?.[0];
	return day ? toDate(`${day} UTC`) : null;
}

async function fetchAbout(source: string, header: unknown): Promise<unknown | null> {
	const panelOf = (holder: unknown) =>
		stringAt(
			holder,
			'innertubeCommand.showEngagementPanelEndpoint.engagementPanel.engagementPanelSectionListRenderer.content.sectionListRenderer.contents.0.itemSectionRenderer.contents.0.continuationItemRenderer.continuationEndpoint.continuationCommand.token'
		);
	const continuation =
		panelOf(
			field(
				header,
				'description.descriptionPreviewViewModel.rendererContext.commandContext.onTap'
			)
		) ?? panelOf(field(header, 'attribution.attributionViewModel.suffix.commandRuns.0.onTap'));
	if (!continuation) return null;
	const data = await innertube(source, 'browse', { continuation });
	const [about] = descend(data.onResponseReceivedEndpoints, 'aboutChannelRenderer');
	return field(about, 'metadata.aboutChannelViewModel') ?? null;
}
async function fetchChannelPage(channelId: string): Promise<ChannelPage | null> {
	const source = '[YouTube] Channel';
	const data = await innertube(source, 'browse', { browseId: channelId });

	const metadata = field(data, 'metadata.channelMetadataRenderer');
	const id = stringAt(metadata, 'externalId');
	if (!id) return null;
	const name = stringAt(metadata, 'title');
	if (!name) throw new ProviderError(source, 502);

	const header = field(data, 'header.pageHeaderRenderer.content.pageHeaderViewModel');
	const headerText = JSON.stringify(header ?? {});

	const about = await fetchAbout(source, header).catch((err): null => {
		log.warn('YouTube', `Could not read the about panel of ${channelId}`, err);
		return null;
	});

	return {
		basics: {
			id,
			name,
			description: stringAt(metadata, 'description')?.trim() || null,
			source:
				stringAt(metadata, 'vanityChannelUrl')?.replace(/^http:/, 'https:') ??
				channelUrl(channelId),
			avatar: largest(field(metadata, 'avatar.thumbnails')) ?? '',
			banner: largest(field(header, 'banner.imageBannerViewModel.image.sources')),
			followers: parseCount(
				stringAt(about, 'subscriberCountText') ??
					headerText.match(/"content":"([\d.,]+[KMB]? subscribers?)"/)?.[1]
			),
			createdAt: parseJoined(stringAt(about, 'joinedDateText.content')),
			verified: /CHECK_CIRCLE_FILLED|OFFICIAL_ARTIST_BADGE/.test(headerText)
		},
		socials: toSocials(list(about, 'links'))
	};
}

export async function loadChannelPage(channelId: string): Promise<ChannelPage> {
	let failure: unknown = new ProviderError('[YouTube] Channel', 404);

	try {
		const page = await fetchChannelPage(channelId);
		if (page) return page;
	} catch (err) {
		failure = err;

		if (alternatives().length) {
			log.warn('YouTube', `InnerTube could not provide ${channelId}`, err);
		}
	}

	const basics = await askAlternatives(`the channel ${channelId}`, (api) =>
		api.channel(channelId)
	);
	if (basics) return { basics, socials: [] };

	throw failure;
}
