import { lurkologyLive } from '#lib/server/sources/lurkology/index.ts';
import { defineServerProvider } from '#lib/server/providers/types.ts';
import { searchKickChannel, getKickChannel } from './channel.server';
import { getKickGlobalBadges, getKickBadge } from './badges.server';
import { getKickGlobalEmotes, getKickEmote } from './emotes.server';
import EmoteDates from './data/global-emote-dates.json';
import BadgeDates from './data/global-badge-dates.json';
import { emoteUploadDate } from './emotes.server';

export default defineServerProvider({
	emote: getKickEmote,
	globalEmotes: getKickGlobalEmotes,

	badge: getKickBadge,
	globalBadges: getKickGlobalBadges,

	channel: getKickChannel,
	searchChannels: searchKickChannel,
	liveChannels: lurkologyLive('kick'),

	dates: {
		local: { emotes: EmoteDates, badges: BadgeDates },
		track: ['emotes'],
		emoteAdded: emoteUploadDate
	}
});
