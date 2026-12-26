import type { ChannelData, Extras, Badge, Emote, Set } from '#lib/types/common.ts';

import { baseEmoteId, getProvider } from '#lib/providers/index.ts';

/**
 * Which pages search engines should index. Any channel, emote or set of every platform has a page
 * here, millions in total, and most hold a name and an image. Search engines rate a site by all
 * the pages they find, so the ones nobody would search for ask not to be indexed
 */
const MIN_SET_EMOTES = 5;
export const MIN_EMOTE_CHANNELS = 5;
const MIN_FOLLOWERS = 100;

export function isEmoteIndexable(emote: Emote, extras: Extras | null = null): boolean {
	// Recoloured and flipped copies (`25_SG`) are variants listed in the page of their base emote
	if (baseEmoteId(emote.provider, emote.id) !== emote.id) return false;
	if (emote.global || emote.special) return true;
	if (emote.approved === false) return false;
	// Its history is written nowhere else
	if (extras?.origin.length) return true;
	if (emote.deleted || !emote.public) return false;

	// Platforms do not count channels, and a failed count says nothing about the emote
	const counted = !!getProvider(emote.provider)?.emoteChannels && !emote.channels.failed;
	return !counted || emote.channels.total >= MIN_EMOTE_CHANNELS;
}

/** Channels repeat the same dozens of subscriber and Bits badges, only the image changes */
export const isBadgeIndexable = (badge: Badge): boolean => badge.global;

export const isSetIndexable = (set: Set): boolean => set.emotes.length >= MIN_SET_EMOTES;

export function isChannelIndexable({ user, content }: ChannelData): boolean {
	if (user.followers >= MIN_FOLLOWERS) return true;

	const { follower, sub, subT2, subT3, bits, special, campaign } = content;
	return [follower, sub, subT2, subT3, bits, special, campaign].some(
		(group) => !!group && group.emotes.length + group.badges.length > 0
	);
}
