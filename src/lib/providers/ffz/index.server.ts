import { getFFZGlobalEmotes, getFFZChannels, getFFZEmotes, getFFZEmote } from './emotes.server';
import { potatChannelUsage } from '#lib/server/sources/potat/index.ts';
import { defineServerProvider } from '#lib/server/providers/types.ts';
import { searchFFZEmotes } from './search.server';
import { getFFZSet } from './sets.server';

export default defineServerProvider({
	emote: getFFZEmote,
	globalEmotes: getFFZGlobalEmotes,
	set: getFFZSet,
	searchEmotes: searchFFZEmotes,
	emoteChannels: getFFZChannels,
	channelEmotes: {
		twitch: (id) => getFFZEmotes(id, 'twitch'),
		youtube: (id) => getFFZEmotes(id, 'youtube')
	},
	usage: { channel: potatChannelUsage('FFZ') }
});
