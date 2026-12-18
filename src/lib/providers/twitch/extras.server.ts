import type { ExtraInfo } from '#lib/server/providers/types.ts';
import type { Badge, Emote } from '#lib/types/common.ts';

import { fetchStreamDatabase } from '#lib/server/sources/streamdatabase/index.ts';
import { customBadges } from './badges.server';
import { TWITCH_ID } from './shared.server';

export const emoteExtras = async (emote: Emote, baseId: string): Promise<ExtraInfo | null> =>
	!emote.owner || emote.owner.id === TWITCH_ID
		? fetchStreamDatabase('global-emotes', encodeURIComponent(baseId))
		: null;

export function badgeExtras(badge: Badge, badgeId: string): Promise<ExtraInfo | null> {
	const channel = badge.owner?.username?.toLowerCase();

	return channel && customBadges.includes(badge.id)
		? fetchStreamDatabase('channel-badges', `${encodeURIComponent(channel)}/${badgeId}`)
		: fetchStreamDatabase('global-badges', badgeId);
}
