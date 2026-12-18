import type { BadgeContext, EmoteContext } from '#lib/server/providers/context.ts';
import type { Emotes, Badge, Emote } from '#lib/types/common.ts';

import {
	YOUTUBE_CHANNEL,
	COMMENT_VIDEOS,
	GLOBAL_EMOJIS,
	youtubeOwner,
	channelUrl,
	emoteImage,
	badgeImage
} from './shared.server';
import { membershipName, toBadgeList, toEmoteList, findPerks, toEmotes } from './perks.server';
import { TAB_VIDEOS, listVideos, aired } from './videos.server';
import { ProviderError, exists } from '#lib/server/http.ts';
import { readComments } from './samples.server';
import { log } from '#lib/server/logger.ts';
import Globals from './data/globals.json';

async function requireImage(source: string, url: string): Promise<void> {
	if (!(await exists(url))) throw new ProviderError(source, 404);
}

export async function getYouTubeEmote(emoteId: string, ctx: EmoteContext): Promise<Emote> {
	const { global } = ctx;

	const perks = global ? null : await findPerks(emoteId);
	const known = perks?.emotes.find((emote) => emote.id === emoteId);

	if (!global && !known) await requireImage('[YouTube] Emote', emoteImage(emoteId, 48));

	const owner = global ? youtubeOwner : known && perks ? perks.channel : null;

	return {
		id: emoteId.toString(),
		name: global?.name ?? known?.name ?? '',
		provider: 'youtube',
		tags: [],
		artist: null,
		owner,
		images: [24, 48, 96].map((size) => emoteImage(emoteId, size)),
		source: owner?.id && !global ? `${channelUrl(owner.id)}/join` : 'https://youtube.com',
		createdAt: null,
		approved: true,
		type: global ? 'GLOBALS' : known ? 'MEMBERS' : 'CHANNEL',
		public: true,
		animated: false,
		global: !!global,
		deleted: false,
		channels: {
			total: 0,
			list: []
		}
	};
}

function bundledGlobalEmotes(): Emotes[] {
	return Globals.map((emoji) => ({
		id: emoji.id.toString(),
		name: emoji.name,
		image: emoji.image,
		owner: null,
		provider: 'youtube',
		animated: false
	}));
}

/** Throws when YouTube is unreachable, so the cache keeps serving the last list it read */
export async function getYouTubeGlobalEmotes(): Promise<Emotes[]> {
	const videos = await listVideos(YOUTUBE_CHANNEL, TAB_VIDEOS);

	for (const videoId of aired(videos).slice(0, COMMENT_VIDEOS)) {
		const comments = await readComments(videoId);
		const emotes = toEmoteList(toEmotes(comments?.emojis ?? [], GLOBAL_EMOJIS));

		// YouTube's global emojis are all still images
		if (emotes.length) return emotes.map((emote) => ({ ...emote, animated: false }));
	}

	log.warn('YouTube', 'The global emojis were not listed, using the bundled copy');
	return bundledGlobalEmotes();
}

export async function getYouTubeBadge(badgeId: string, ctx: BadgeContext): Promise<Badge> {
	const { i18n } = ctx;
	const [id] = badgeId.split('/');

	const perks = await findPerks(id);
	const known = perks?.badges.find((badge) => badge.id === id);

	if (!known) await requireImage('[YouTube] Badge', badgeImage(id, 64));

	const owner = known && perks ? perks.channel : null;
	const related = known && perks ? perks.badges.filter((badge) => badge.id !== id) : [];

	return {
		id,
		name: known ? membershipName(i18n, known.months) : i18n.t('badge.youtube.member'),
		provider: 'youtube',
		owner,
		images: [16, 32, 64].map((size) => badgeImage(id, size)),
		description: null,
		version: '',
		related: { total: related.length, list: toBadgeList(related, i18n) },
		setId: null,
		type: 'MEMBERS',
		global: false,
		source: owner?.id ? `${channelUrl(owner.id)}/join` : null,
		createdAt: null
	};
}
