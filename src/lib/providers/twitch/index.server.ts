import { getTwitchGlobalBadges, resolveTwitchBadgeId, getTwitchBadge } from './badges.server';
import { fetchStreamDatabaseDates } from '#lib/server/sources/streamdatabase/index.ts';
import { getTwitchGlobalEmotes, getTwitchEmote, getTwitchSet } from './emotes.server';
import { potatChannelUsage, getBadgeUsage } from '#lib/server/sources/potat/index.ts';
import { searchTwitchChannel, searchTwitchEmotes } from './search.server';
import { lurkologyLive } from '#lib/server/sources/lurkology/index.ts';
import { defineServerProvider } from '#lib/server/providers/types.ts';
import { badgeExtras, emoteExtras } from './extras.server';
import { getTwitchVariants } from './variants.server';
import { getTwitchChannel } from './channel.server';
import EmoteDates from './data/emote-dates.json';
import { TWITCH_ID } from './shared.server';

export default defineServerProvider({
	emote: getTwitchEmote,
	globalEmotes: getTwitchGlobalEmotes,
	set: getTwitchSet,
	searchEmotes: searchTwitchEmotes,
	variants: getTwitchVariants,

	badge: getTwitchBadge,
	resolveBadge: resolveTwitchBadgeId,
	globalBadges: getTwitchGlobalBadges,

	channel: getTwitchChannel,
	searchChannels: searchTwitchChannel,
	liveChannels: lurkologyLive('twitch'),

	extras: { emote: emoteExtras, badge: badgeExtras },
	dates: {
		local: { emotes: EmoteDates },
		globalEmotes: () => fetchStreamDatabaseDates('global-emotes'),
		globalBadges: () => fetchStreamDatabaseDates('global-badges'),
		globalSet: '0'
	},
	usage: {
		channel: potatChannelUsage('TWITCH'),
		globalBadges: getBadgeUsage,
		// The Twitch account owns the global emotes
		tracksChat: (channelId) => /^\d+$/.test(channelId) && channelId !== TWITCH_ID
	},
	origins: { context: true, exact: true, artists: true }
});
