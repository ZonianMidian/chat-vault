import { getJilTVGlobalEmotes, getJilTVChannels, getJilTVEmote } from './emotes.server';
import { getJilTVEmotes, getJilTVUsage, getJilTVSet } from './sets.server';
import { globalBadgeById } from '#lib/server/providers/globalBadge.ts';
import { globalPaintById } from '#lib/server/providers/globalPaint.ts';
import { defineServerProvider } from '#lib/server/providers/types.ts';
import { getJilTVGlobalBadges } from './badges.server';
import { getJilTVGlobalPaints } from './paints.server';
import { searchJilTVEmotes } from './search.server';

export default defineServerProvider({
	emote: getJilTVEmote,
	globalEmotes: getJilTVGlobalEmotes,
	globalBadges: getJilTVGlobalBadges,
	badge: globalBadgeById('jiltv'),
	globalPaints: getJilTVGlobalPaints,
	paint: globalPaintById('jiltv'),
	cache: { badge: false, paint: false },
	set: getJilTVSet,
	searchEmotes: searchJilTVEmotes,
	emoteChannels: getJilTVChannels,
	channelEmotes: {
		twitch: (id) => getJilTVEmotes(id, 'TWITCH'),
		kick: (id) => getJilTVEmotes(id, 'KICK'),
		youtube: (id) => getJilTVEmotes(id, 'YOUTUBE')
	},
	usage: { channel: getJilTVUsage }
});
