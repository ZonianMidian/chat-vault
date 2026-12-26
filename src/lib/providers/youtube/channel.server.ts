import type { ChannelData, OfflineInfo, StreamInfo } from '#lib/types/common.ts';
import type { Translator } from '#lib/server/i18n.ts';
import type { StreamLookup } from './stream.server';
import type { ChannelPage } from './profile.server';
import type { Video } from './videos.server';
import type { Perks } from './perks.server';

import { ensureIndexed, toBadgeList, toEmoteList, getPerks } from './perks.server';
import { videoDetails, findStream, noStream } from './stream.server';
import { resolveYouTubeChannelId } from './search.server';
import { DEFAULT_COLOR } from '#lib/utils/color.ts';
import { loadChannelPage } from './profile.server';
import { listUploads } from './videos.server';
import { log } from '#lib/server/logger.ts';

/** YouTube has no default offline image */
const GENERIC_OFFLINE = 'https://www.youtube.com/img/desktop/yt_1200.png';

interface ChannelSnapshot extends ChannelPage {
	stream: StreamInfo | null;
	offline: OfflineInfo | null;
	perks: Perks | null;
}

/** The last stream, else the last video, else the banner, else a generic image */
async function offlineInfo(
	latest: Video | undefined,
	banner: Promise<string | null>,
	hl: string
): Promise<OfflineInfo> {
	if (!latest) return { title: null, image: (await banner) ?? GENERIC_OFFLINE };

	return {
		title: latest.title,
		image: latest.thumbnail ?? `https://i.ytimg.com/vi/${latest.id}/hqdefault.jpg`,
		...(await videoDetails(latest.id, hl))
	};
}

async function loadChannel(channelId: string, hl: string): Promise<ChannelSnapshot> {
	const page = loadChannelPage(channelId);
	const lookup = findStream(channelId, hl).catch((err): StreamLookup => {
		log.warn('YouTube', `Could not look for the stream of ${channelId}`, err);
		return noStream;
	});

	const uploads = listUploads(channelId, hl);

	const offline = Promise.all([lookup, uploads]).then(([{ stream, latest }, videos]) =>
		stream
			? null
			: offlineInfo(
					latest ?? videos.find((video) => !video.live && !video.upcoming),
					page.then(({ basics }) => basics.banner),
					hl
				)
	);

	const [{ basics, socials }, { stream }, perks, offlineData] = await Promise.all([
		page,
		lookup,
		getPerks(channelId, { page, lookup, uploads }).catch((err): null => {
			log.warn('YouTube', `Could not get the membership perks of ${channelId}`, err);
			return null;
		}),
		offline
	]);

	return { basics, socials, stream, offline: offlineData, perks };
}

export async function getYouTubeChannel(channel: string, i18n: Translator): Promise<ChannelData> {
	const channelId = await resolveYouTubeChannelId(channel);

	const { basics, socials, stream, offline, perks } = await loadChannel(channelId, i18n.locale);

	if (perks) await ensureIndexed(perks);

	return {
		provider: 'youtube',
		source: basics.source,
		user: {
			id: basics.id,
			color: DEFAULT_COLOR,
			backgroundColor: '#0f0f0f',
			createdAt: basics.createdAt,
			bio: basics.description,
			username: basics.name,
			slug: basics.id,
			followers: basics.followers,
			roles: {
				isAffiliate: false,
				isPartner: basics.verified,
				isStaff: false
			},
			socials,
			badge: null,
			images: {
				avatar: basics.avatar,
				banner: basics.banner
			},
			stream,
			offline: offline ?? null
		},
		content: {
			follower: { emotes: [], badges: [] },
			sub: {
				title: null,
				emotes: toEmoteList(perks?.emotes ?? []),
				badges: toBadgeList(perks?.badges ?? [], i18n)
			},
			subT2: null,
			subT3: null,
			bits: { emotes: [], badges: [] },
			special: { emotes: [], badges: [] },
			campaign: { emotes: [], badges: [] }
		}
	};
}
