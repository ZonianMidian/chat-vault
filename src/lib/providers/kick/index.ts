import { defineProvider } from '../types';

export default defineProvider({
	id: 'kick',
	name: 'Kick',
	website: 'https://kick.com',
	order: 2,
	kind: 'platform',

	// Emotes outside the globals are only found through their channel: `<id>/<channel>`
	emoteIdPattern: /^\d+(\/[\w-]+)?$/,
	emoteImage: (id) => `https://files.kick.com/emotes/${id}/fullsize`,
	emoteLinks: [{ hosts: ['kick.com'], path: /^\/emotes\/(\d+)/ }],

	channel: {
		hosts: ['kick.com'],
		paths: ['*/:username/*', '*/:username*'],
		reserved: [
			'browse',
			'dashboard',
			'settings',
			'privacy',
			'terms',
			'guidelines',
			'support',
			'about',
			'jobs',
			'press',
			'api',
			'developers',
			'mobile',
			'download',
			'legal',
			'blog',
			'help',
			'contact',
			'categories'
		],
		isLogin: (login) => /^[a-zA-Z0-9_-]{1,25}$/.test(login),
		url: (login) => `https://kick.com/${login}`,
		searchOrder: 1
	},

	detectMotion: ['emote', 'badge'],
	images: {
		sizes: { emote: [35, 70, 140], badge: [36, 72, 144] },
		noCors: ['emote', 'badge'],
		// Every size points to the same full-size file
		fixedSize: ['emote']
	}
});
