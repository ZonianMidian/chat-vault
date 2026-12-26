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
import SpecialDates from './data/special-emote-dates.json';
import GlobalDates from './data/global-emote-dates.json';
import { readComments } from './samples.server';
import { log } from '#lib/server/logger.ts';

const specialType = (name: string): string =>
	name.startsWith(':levels_') ? 'LEVELS' : 'LIMITED_TIME';

function emoteType(ctx: EmoteContext, membership: boolean): string {
	const { global, special, removed } = ctx;
	if (global) return 'GLOBALS';
	if (special) return special.type ?? specialType(special.name);
	if (removed) return removed.type ?? 'GLOBALS';
	return membership ? 'MEMBERS' : 'CHANNEL';
}

async function requireImage(source: string, url: string): Promise<void> {
	if (!(await exists(url))) throw new ProviderError(source, 404);
}

export async function getYouTubeEmote(emoteId: string, ctx: EmoteContext): Promise<Emote> {
	const { global, special, removed } = ctx;
	const listed = global ?? special;
	const official = !!listed || !!removed;

	const perks = official ? null : await findPerks(emoteId);
	const known = perks?.emotes.find((emote) => emote.id === emoteId);

	if (!official && !known) await requireImage('[YouTube] Emote', emoteImage(emoteId, 48));

	const owner = official ? youtubeOwner : known && perks ? perks.channel : null;

	return {
		id: emoteId.toString(),
		name: listed?.name ?? removed?.emoteName ?? known?.name ?? '',
		provider: 'youtube',
		tags: [],
		artist: null,
		owner,
		images: removed?.image
			? [removed.image]
			: [24, 48, 96].map((size) => emoteImage(emoteId, size)),
		source: owner?.id && !official ? `${channelUrl(owner.id)}/join` : 'https://youtube.com',
		createdAt: null,
		approved: true,
		type: emoteType(ctx, !!known),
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
	const listed = Object.entries(GlobalDates).filter(([, { removedAt }]) => !removedAt);
	return toEmoteList(listed.map(([id, { emoteName }]) => ({ id, name: emoteName })));
}

interface OfficialEmotes {
	global: Emotes[];
	hidden: Emotes[];
}

async function readOfficialEmotes(): Promise<OfficialEmotes | null> {
	const videos = await listVideos(YOUTUBE_CHANNEL, TAB_VIDEOS);

	for (const videoId of aired(videos).slice(0, COMMENT_VIDEOS)) {
		const comments = await readComments(videoId);
		const emotes = toEmoteList(toEmotes(comments?.emojis ?? [], GLOBAL_EMOJIS));
		if (!emotes.length) continue;

		const hidden = new Set(toEmotes(comments?.hidden ?? [], GLOBAL_EMOJIS).map(({ id }) => id));
		const special = (id: string) => hidden.has(id) || id in SpecialDates;

		return {
			global: emotes.filter(({ id }) => !special(id)),
			hidden: emotes
				.filter(({ id }) => special(id))
				.map((emote) => ({ ...emote, type: specialType(emote.name) }))
		};
	}
	return null;
}

/** Throws when YouTube is unreachable, so the cache keeps serving the last list it read */
export async function getYouTubeGlobalEmotes(): Promise<Emotes[]> {
	const emotes = await readOfficialEmotes();
	if (emotes) return emotes.global;

	log.warn('YouTube', 'The global emojis were not listed, using the bundled copy');
	return bundledGlobalEmotes();
}

/** The ones missing from the emoji picker, the records add the ones that come back every year */
export async function getYouTubeSpecialEmotes(): Promise<Emotes[]> {
	const emotes = await readOfficialEmotes();
	if (!emotes) throw new ProviderError('[YouTube] Special Emotes', 502);
	return emotes.hidden;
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
		animated: false,
		related: { total: related.length, list: toBadgeList(related, i18n) },
		setId: null,
		type: 'MEMBERS',
		global: false,
		source: owner?.id ? `${channelUrl(owner.id)}/join` : null,
		createdAt: null
	};
}
