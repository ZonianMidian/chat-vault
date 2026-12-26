import { getBTTVGlobalEmotes, getBTTVChannels, getBTTVEmotes, getBTTVEmote } from './emotes.server';
import { getBTTVPaintUserIds, getBTTVPaintOwners } from '#lib/server/sources/lilb/index.ts';
import { getBTTVGlobalBadges, getBTTVBadgeUsers } from './badges.server';
import { globalBadgeById } from '#lib/server/providers/globalBadge.ts';
import { potatChannelUsage } from '#lib/server/sources/potat/index.ts';
import { globalPaintById } from '#lib/server/providers/globalPaint.ts';
import { defineServerProvider } from '#lib/server/providers/types.ts';
import { twitchIdPage } from '#lib/providers/twitch/users.server.ts';
import { searchBTTVEmotes } from './search.server';
import { getBTTVPaints } from './paints.server';
import { getBTTVSet } from './sets.server';

export default defineServerProvider({
	emote: getBTTVEmote,
	globalEmotes: getBTTVGlobalEmotes,
	globalBadges: getBTTVGlobalBadges,
	badge: globalBadgeById('bttv', '99257753'),
	badgeUsers: getBTTVBadgeUsers,
	globalPaints: getBTTVPaints,
	paint: globalPaintById('bttv', '99257753'),
	paintUsers: (id, page) => twitchIdPage((...args) => getBTTVPaintUserIds(id, ...args), page),
	cache: { badge: false, paint: false },
	set: getBTTVSet,
	searchEmotes: searchBTTVEmotes,
	emoteChannels: (id, _page, before) => getBTTVChannels(id, before),
	channelEmotes: {
		twitch: (id) => getBTTVEmotes(id, 'twitch'),
		youtube: (id) => getBTTVEmotes(id, 'youtube')
	},
	usage: { channel: potatChannelUsage('BTTV'), globalPaints: getBTTVPaintOwners }
});
