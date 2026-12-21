import { objectIdToUlid, isObjectId, ulidDate } from '#lib/utils/ids.ts';
import { CHANNELS_PER_PAGE } from '#lib/types/common.ts';
import { defineProvider } from '../types';

const ULID = /^[0-9A-HJKMNP-TV-Z]{26}$/i;

export const CHANNEL_REQUEST_SIZE = 100;
export const CHANNEL_REQUESTS = 10;

export default defineProvider({
	id: '7tv',
	name: '7TV',
	website: 'https://7tv.app',
	order: 5,
	kind: 'extension',
	aliases: ['stv', 'seventv'],

	// 7TV v2 used MongoDB ObjectIds and v3 turned them into ULIDs with the same timestamp
	canonicalId: (id) => (isObjectId(id) ? objectIdToUlid(id) : id),
	emoteDate: ulidDate,
	emoteImage: (id) => `https://cdn.7tv.app/emote/${id}/4x.webp`,
	emoteLinks: [{ hosts: ['7tv.app', '7tv.io'], path: /^\/(?:v\d\/)?emotes?\/([0-9A-Za-z]+)/ }],
	emoteIdScore: (id) => (ULID.test(id) ? 3 : isObjectId(id) ? 1 : 0),

	emoteSearch: {
		order: 0,
		zeroWidth: true,
		personal: true,
		owner: true,
		date: true,
		minQuery: 1
	},
	// The last full page of the 1000 channels 7TV can list
	emoteChannels: {
		paging: 'page',
		pageLimit: Math.floor((CHANNEL_REQUEST_SIZE * CHANNEL_REQUESTS) / CHANNELS_PER_PAGE)
	},

	images: {
		sizes: { emote: [32, 64, 96, 128], badge: [18, 36, 54, 72] },
		slowHosts: /^https?:\/\/cdn\.7tv\.app\//i
	}
});
