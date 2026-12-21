import type { ServerProvider } from '#lib/server/providers/types.ts';

import { fetchStreamDatabase } from '#lib/server/sources/streamdatabase/index.ts';
import { customBadges } from './badges.server';
import { TWITCH_ID } from './shared.server';

export const extras = {
	supportsEmote: (emote) => emote.global || !emote.owner || emote.owner.id === TWITCH_ID,
	supportsBadge: (badge) =>
		badge.global || !badge.owner || (!!badge.owner.username && customBadges.includes(badge.id)),
	emote: (_, baseId) => fetchStreamDatabase('global-emotes', encodeURIComponent(baseId)),
	badge: (badge, badgeId) => {
		const channel = badge.owner?.username?.toLowerCase();
		if (badge.global || !channel) return fetchStreamDatabase('global-badges', badgeId);
		return fetchStreamDatabase('channel-badges', `${encodeURIComponent(channel)}/${badgeId}`);
	}
} satisfies NonNullable<ServerProvider['extras']>;
