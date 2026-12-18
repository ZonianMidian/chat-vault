import { get7TVGlobalEmotes, get7TVChannels, get7TVEmotes, get7TVEmote } from './emotes.server';
import { potatChannelUsage } from '#lib/server/sources/potat/index.ts';
import { defineServerProvider } from '#lib/server/providers/types.ts';
import { get7TVYouTubeEmotes } from './legacy.server';
import { search7TVEmotes } from './search.server';
import { get7TVSet } from './sets.server';

export default defineServerProvider({
	emote: get7TVEmote,
	globalEmotes: get7TVGlobalEmotes,
	set: get7TVSet,
	searchEmotes: search7TVEmotes,
	emoteChannels: get7TVChannels,
	channelEmotes: {
		twitch: (id) => get7TVEmotes(id, 'twitch'),
		kick: (id) => get7TVEmotes(id, 'kick'),
		youtube: get7TVYouTubeEmotes
	},
	usage: { channel: potatChannelUsage('STV') }
});
