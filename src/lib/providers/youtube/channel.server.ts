import type { ChannelData, OfflineInfo, StreamInfo } from '#lib/types/common.ts';
import type { Translator } from '#lib/server/i18n.ts';
import type { StreamLookup } from './stream.server';
import type { ChannelPage } from './profile.server';
import type { Perks } from './perks.server';

import { ensureIndexed, toBadgeList, toEmoteList, getPerks } from './perks.server';
import { resolveYouTubeChannelId } from './search.server';
import { findStream, noStream } from './stream.server';
import { loadChannelPage } from './profile.server';
import { listUploads } from './videos.server';
import { log } from '#lib/server/logger.ts';

interface ChannelSnapshot extends ChannelPage {
	stream: StreamInfo | null;
	offline: OfflineInfo | null;
	perks: Perks | null;
}

async function loadChannel(channelId: string): Promise<ChannelSnapshot> {
	const page = loadChannelPage(channelId);
	const lookup = findStream(channelId).catch((err): StreamLookup => {
		log.warn('YouTube', `Could not look for the stream of ${channelId}`, err);
		return noStream;
	});

	const uploads = listUploads(channelId);

	const [{ basics, socials }, { stream }, videos, perks] = await Promise.all([
		page,
		lookup,
		uploads,
		getPerks(channelId, { page, lookup, uploads }).catch((err): null => {
			log.warn('YouTube', `Could not get the membership perks of ${channelId}`, err);
			return null;
		})
	]);

	const latest = videos.find((video) => !video.live && !video.upcoming);
	const offline: OfflineInfo | null = latest
		? {
				title: latest.title,
				image: latest.thumbnail ?? `https://i.ytimg.com/vi/${latest.id}/hqdefault.jpg`
			}
		: null;

	return { basics, socials, stream, offline, perks };
}

export async function getYouTubeChannel(channel: string, i18n: Translator): Promise<ChannelData> {
	const channelId = await resolveYouTubeChannelId(channel);

	const { basics, socials, stream, offline, perks } = await loadChannel(channelId);

	if (perks) await ensureIndexed(perks);

	return {
		provider: 'youtube',
		source: basics.source,
		user: {
			id: basics.id,
			color: '#666666',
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
