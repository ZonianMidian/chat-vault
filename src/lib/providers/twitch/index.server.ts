import { getTwitchGlobalBadges, resolveTwitchBadgeId, getTwitchBadge } from './badges.server';
import { fetchStreamDatabaseDates } from '#lib/server/sources/streamdatabase/index.ts';
import { getTwitchGlobalEmotes, getTwitchEmote, getTwitchSet } from './emotes.server';
import { potatChannelUsage, getBadgeUsage } from '#lib/server/sources/potat/index.ts';
import { searchTwitchChannel, searchTwitchEmotes } from './search.server';
import { lurkologyLive } from '#lib/server/sources/lurkology/index.ts';
import { defineServerProvider } from '#lib/server/providers/types.ts';
import SpecialDates from './data/special-emote-dates.json';
import { getTwitchSpecialEmotes } from './specials.server';
import BadgeDates from './data/global-badge-dates.json';
import EmoteDates from './data/global-emote-dates.json';
import { getTwitchVariants } from './variants.server';
import { getTwitchChannel } from './channel.server';
import { TWITCH_ID } from './shared.server';
import { extras } from './extras.server';

export default defineServerProvider({
	emote: getTwitchEmote,
	globalEmotes: getTwitchGlobalEmotes,
	specialEmotes: getTwitchSpecialEmotes,
	set: getTwitchSet,
	searchEmotes: searchTwitchEmotes,
	variants: getTwitchVariants,

	badge: getTwitchBadge,
	resolveBadge: resolveTwitchBadgeId,
	globalBadges: getTwitchGlobalBadges,

	channel: getTwitchChannel,
	searchChannels: searchTwitchChannel,
	liveChannels: lurkologyLive('twitch'),

	extras,
	dates: {
		local: { emotes: EmoteDates, badges: BadgeDates, specials: SpecialDates },
		track: ['emotes', 'badges', 'specials'],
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
