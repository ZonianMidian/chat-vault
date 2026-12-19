import { getFFZGlobalEmotes, getFFZChannels, getFFZEmotes, getFFZEmote } from './emotes.server';
import { globalBadgeById } from '#lib/server/providers/globalBadge.ts';
import { potatChannelUsage } from '#lib/server/sources/potat/index.ts';
import { getFFZGlobalBadges, getFFZBadgeUsers } from './badges.server';
import { defineServerProvider } from '#lib/server/providers/types.ts';
import { searchFFZEmotes } from './search.server';
import { getFFZSet } from './sets.server';

export default defineServerProvider({
	emote: getFFZEmote,
	globalEmotes: getFFZGlobalEmotes,
	globalBadges: getFFZGlobalBadges,
	badge: globalBadgeById('ffz', '46622312'),
	badgeUsers: getFFZBadgeUsers,
	cache: { badge: false },
	set: getFFZSet,
	searchEmotes: searchFFZEmotes,
	emoteChannels: getFFZChannels,
	channelEmotes: {
		twitch: (id) => getFFZEmotes(id, 'twitch'),
		youtube: (id) => getFFZEmotes(id, 'youtube')
	},
	usage: { channel: potatChannelUsage('FFZ') }
});
