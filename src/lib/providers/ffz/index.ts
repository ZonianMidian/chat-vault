import { defineProvider } from '../types';

export default defineProvider({
	id: 'ffz',
	name: 'FrankerFaceZ',
	website: 'https://frankerfacez.com',
	order: 4,
	kind: 'extension',
	aliases: ['frankerfacez'],

	emoteImage: (id) => `https://cdn.frankerfacez.com/emote/${id}/4`,
	emoteLinks: [{ hosts: ['frankerfacez.com'], path: /^\/(?:v\d\/)?(?:emoticon|emote)\/(\d+)/ }],
	emoteIdScore: (id) => (/^\d{1,9}$/.test(id) ? 2 : 0),

	emoteSearch: {
		order: 2,
		zeroWidth: true,
		personal: false,
		owner: true,
		date: true,
		minQuery: 1
	},
	emoteChannels: { paging: 'page' },

	images: {
		sizes: { emote: [32, 64, 128], badge: [18, 36, 72] }
	}
});
