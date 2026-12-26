import type { YouTubeLiveCursor } from './search.server';

import {
	getYouTubeSpecialEmotes,
	getYouTubeGlobalEmotes,
	getYouTubeEmote,
	getYouTubeBadge
} from './emotes.server';
import {
	resolveYouTubeChannelId,
	getYouTubeLiveChannels,
	searchYouTubeChannel
} from './search.server';
import { defineServerProvider } from '#lib/server/providers/types.ts';
import SpecialDates from './data/special-emote-dates.json';
import EmoteDates from './data/global-emote-dates.json';
import { getYouTubeChannel } from './channel.server';

const isCursor = (value: unknown): value is YouTubeLiveCursor =>
	typeof (value as YouTubeLiveCursor)?.token === 'string' &&
	typeof (value as YouTubeLiveCursor)?.visitor === 'string';

export default defineServerProvider({
	emote: getYouTubeEmote,
	globalEmotes: getYouTubeGlobalEmotes,
	specialEmotes: getYouTubeSpecialEmotes,
	badge: getYouTubeBadge,

	channel: getYouTubeChannel,
	resolveChannel: resolveYouTubeChannelId,
	searchChannels: searchYouTubeChannel,
	// Continuation tokens are single-use, so a failed page can't be retried
	liveChannels: {
		page: (cursor: YouTubeLiveCursor | null, count: number) =>
			cursor ? getYouTubeLiveChannels(cursor, count) : getYouTubeLiveChannels(),
		isCursor
	},

	dates: {
		local: { emotes: EmoteDates, specials: SpecialDates },
		track: ['emotes', 'specials'],
		partial: ['specials']
	}
});
