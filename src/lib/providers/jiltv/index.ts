import { ulidDate } from '#lib/utils/ids.ts';
import { defineProvider } from '../types';

const ULID = /^[0-9A-HJKMNP-TV-Z]{26}$/i;

export default defineProvider({
	id: 'jiltv',
	name: 'JilTV',
	website: 'https://jiltv.app',
	order: 6,
	kind: 'extension',
	aliases: ['jtv'],
	canonicalId: (id) => id.toUpperCase(),
	emoteDate: ulidDate,
	emoteIdPattern: ULID,
	emoteLinks: [{ hosts: ['jiltv.app'], path: /^\/emotes\/([0-9A-HJKMNP-TV-Z]{26})(?:\/|$)/i }],
	emoteIdScore: (id) => (ULID.test(id) ? 2 : 0),
	emoteSearch: {
		order: 4,
		zeroWidth: true,
		personal: false,
		owner: true,
		date: true,
		minQuery: 1
	},
	emoteChannels: { paging: 'page', pageLimit: 6 },
	detectMotion: ['badge', 'paint'],
	images: {
		sizes: { emote: [32, 64, 96, 128], badge: [18, 36, 72, 128] },
		fixedSize: ['badge']
	}
});
