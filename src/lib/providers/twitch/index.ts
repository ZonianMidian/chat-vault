import { defineProvider } from '../types';

const EMOTE_ID = /^(?:emotesv2_[0-9a-f]{32}(?:_[A-Z]{2})?|\d{1,12})$/;

export default defineProvider({
	id: 'twitch',
	name: 'Twitch',
	website: 'https://twitch.tv',
	order: 0,
	kind: 'platform',
	aliases: ['tw', 'ttv'],

	// Modified emotes (`25_SG`) share the dates and origin of their base emote
	baseEmoteId: (id) => (/_[A-Z]{2}$/.test(id) ? id.slice(0, -3) : id),
	emoteImage: (id) => `https://static-cdn.jtvnw.net/emoticons/v2/${id}/default/dark/3.0`,
	emoteLinks: [
		{
			hosts: ['jtvnw.net'],
			path: /^\/emoticons\/v\d\/(emotesv2_[0-9a-f]{32}(?:_[A-Z]{2})?|\d+)/
		}
	],
	emoteIdScore: (id) => (EMOTE_ID.test(id) ? 1 : 0),

	channel: {
		hosts: ['twitch.tv'],
		paths: ['*/u/:username/*', '*/u/:username*', '*/:username/*', '*/:username*'],
		reserved: [
			'directory',
			'settings',
			'friends',
			'following',
			'subscriptions',
			'inventory',
			'wallet',
			'prime',
			'turbo',
			'drops',
			'jobs',
			'security',
			'downloads',
			'creatorcamp',
			'brand',
			'legal',
			'privacy',
			'community-guidelines',
			'p',
			'u'
		],
		isLogin: (login) => /^[a-zA-Z0-9_]{1,25}$/.test(login),
		url: (login) => `https://twitch.tv/${login}`,
		searchOrder: 0
	},

	emoteSearch: {
		order: 3,
		zeroWidth: false,
		personal: false,
		owner: false,
		date: false,
		minQuery: 1
	},

	images: {
		sizes: { emote: [28, 56, 112], badge: [18, 36, 72] }
	}
});
