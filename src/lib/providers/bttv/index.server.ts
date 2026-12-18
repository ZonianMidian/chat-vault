import { getBTTVGlobalEmotes, getBTTVChannels, getBTTVEmotes, getBTTVEmote } from './emotes.server';
import { potatChannelUsage } from '#lib/server/sources/potat/index.ts';
import { defineServerProvider } from '#lib/server/providers/types.ts';
import { searchBTTVEmotes } from './search.server';
import { getBTTVSet } from './sets.server';

export default defineServerProvider({
	emote: getBTTVEmote,
	globalEmotes: getBTTVGlobalEmotes,
	set: getBTTVSet,
	searchEmotes: searchBTTVEmotes,
	emoteChannels: (id, _page, before) => getBTTVChannels(id, before),
	channelEmotes: {
		twitch: (id) => getBTTVEmotes(id, 'twitch'),
		youtube: (id) => getBTTVEmotes(id, 'youtube')
	},
	usage: { channel: potatChannelUsage('BTTV') }
});
