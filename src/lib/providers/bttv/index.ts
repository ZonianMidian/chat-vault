import { base58ToObjectId, objectIdDate, isBase58Id, isObjectId } from '#lib/utils/ids.ts';
import { defineProvider } from '../types';

export default defineProvider({
	id: 'bttv',
	name: 'BetterTTV',
	website: 'https://betterttv.com',
	order: 3,
	kind: 'extension',
	aliases: ['betterttv', 'bettertwitchtv'],

	// Newer BetterTTV links shorten the ObjectId to base58
	canonicalId: (id) => (isBase58Id(id) ? base58ToObjectId(id) : id),
	emoteDate: objectIdDate,
	emoteImage: (id) => `https://cdn.betterttv.net/emote/${id}/3x.webp`,
	emoteLinks: [
		{
			hosts: ['betterttv.com', 'betterttv.net'],
			path: /^\/emotes?\/([0-9a-fA-F]{24}|[1-9A-HJ-NP-Za-km-z]{16,17})(?=[/.]|$)/
		}
	],
	emoteIdScore: (id) => (isObjectId(id) || isBase58Id(id) ? 2 : 0),

	emoteSearch: {
		order: 1,
		zeroWidth: true,
		personal: true,
		owner: true,
		date: true,
		minQuery: 3
	},
	emoteChannels: { paging: 'cursor' },

	detectMotion: ['badge', 'paint'],
	images: {
		sizes: { emote: [28, 56, 112], badge: [18, 36, 72] },
		fixedSize: ['badge'],
		noCors: ['emote', 'badge']
	}
});
