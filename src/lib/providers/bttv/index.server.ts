import { getBTTVGlobalEmotes, getBTTVChannels, getBTTVEmotes, getBTTVEmote } from './emotes.server';
import { getBTTVGlobalBadges, getBTTVBadgeUsers } from './badges.server';
import { globalBadgeById } from '#lib/server/providers/globalBadge.ts';
import { potatChannelUsage } from '#lib/server/sources/potat/index.ts';
import { defineServerProvider } from '#lib/server/providers/types.ts';
import { searchBTTVEmotes } from './search.server';
import { getBTTVSet } from './sets.server';

export default defineServerProvider({
	emote: getBTTVEmote,
	globalEmotes: getBTTVGlobalEmotes,
	globalBadges: getBTTVGlobalBadges,
	badge: globalBadgeById('bttv', '99257753'),
	badgeUsers: getBTTVBadgeUsers,
	cache: { badge: false },
	set: getBTTVSet,
	searchEmotes: searchBTTVEmotes,
	emoteChannels: (id, _page, before) => getBTTVChannels(id, before),
	channelEmotes: {
		twitch: (id) => getBTTVEmotes(id, 'twitch'),
		youtube: (id) => getBTTVEmotes(id, 'youtube')
	},
	usage: { channel: potatChannelUsage('BTTV') }
});
