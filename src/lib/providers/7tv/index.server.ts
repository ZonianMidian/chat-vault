import {
	get7TVPaintUserIds,
	get7TVBadgeUserIds,
	get7TVPaintOwners,
	get7TVBadgeOwners
} from '#lib/server/sources/lilb/index.ts';
import { get7TVGlobalEmotes, get7TVChannels, get7TVEmotes, get7TVEmote } from './emotes.server';
import { globalPaintById } from '#lib/server/providers/globalPaint.ts';
import { globalBadgeById } from '#lib/server/providers/globalBadge.ts';
import { potatChannelUsage } from '#lib/server/sources/potat/index.ts';
import { defineServerProvider } from '#lib/server/providers/types.ts';
import { twitchIdPage } from '#lib/providers/twitch/users.server.ts';
import { get7TVYouTubeEmotes } from './legacy.server';
import { get7TVGlobalBadges } from './badges.server';
import { get7TVGlobalPaints } from './paints.server';
import { search7TVEmotes } from './search.server';
import { get7TVSet } from './sets.server';

export default defineServerProvider({
	emote: get7TVEmote,
	globalEmotes: get7TVGlobalEmotes,
	globalBadges: get7TVGlobalBadges,
	badge: globalBadgeById('7tv', '503012119'),
	badgeUsers: (id, page) => twitchIdPage((...args) => get7TVBadgeUserIds(id, ...args), page),
	globalPaints: get7TVGlobalPaints,
	paint: globalPaintById('7tv', '503012119'),
	paintUsers: (id, page) => twitchIdPage((...args) => get7TVPaintUserIds(id, ...args), page),
	cache: { badge: false, paint: false },
	set: get7TVSet,
	searchEmotes: search7TVEmotes,
	emoteChannels: get7TVChannels,
	channelEmotes: {
		twitch: (id) => get7TVEmotes(id, 'twitch'),
		kick: (id) => get7TVEmotes(id, 'kick'),
		youtube: get7TVYouTubeEmotes
	},
	usage: {
		channel: potatChannelUsage('STV'),
		globalBadges: get7TVBadgeOwners,
		globalPaints: get7TVPaintOwners
	}
});
