import { lurkologyLive } from '#lib/server/sources/lurkology/index.ts';
import { defineServerProvider } from '#lib/server/providers/types.ts';
import { searchKickChannel, getKickChannel } from './channel.server';
import { getKickGlobalBadges, getKickBadge } from './badges.server';
import { getKickGlobalEmotes, getKickEmote } from './emotes.server';
import BadgeDates from './data/badge-dates.json';

export default defineServerProvider({
	emote: getKickEmote,
	globalEmotes: getKickGlobalEmotes,

	badge: getKickBadge,
	globalBadges: async (i18n) => getKickGlobalBadges(i18n),

	channel: getKickChannel,
	searchChannels: searchKickChannel,
	liveChannels: lurkologyLive('kick'),

	dates: { local: { badges: BadgeDates } },
	// The global badges ship with the app
	cache: { globalBadges: false }
});
