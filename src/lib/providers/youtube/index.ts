import { defineProvider } from '../types';

export default defineProvider({
	id: 'youtube',
	name: 'YouTube',
	website: 'https://youtube.com',
	order: 1,
	kind: 'platform',
	aliases: ['yt'],
	emoteImage: (id) => `https://yt3.ggpht.com/${id}=s48-c`,

	channel: {
		hosts: ['youtube.com', 'youtu.be'],
		paths: [
			'*/channel/:username*',
			'*/user/:username*',
			'*/c/:username*',
			'*/@:username*',
			'*/:username*'
		],
		reserved: [
			'watch',
			'playlist',
			'results',
			'feed',
			'trending',
			'subscriptions',
			'library',
			'history',
			'upload',
			'create',
			'studio',
			'analytics',
			'comments',
			'live',
			'gaming',
			'sports',
			'music',
			'news',
			'learning',
			'fashion',
			'account',
			'reporthistory',
			'pair',
			'tv',
			'attribution_link',
			'redirect',
			'supported_browsers',
			't',
			'embed',
			'iframe_api',
			'playlist_ajax',
			'get_video_info',
			'api'
		],
		isLogin(login) {
			if (login.startsWith('@')) return /^@[a-zA-Z0-9_.-]{1,30}$/.test(login);
			if (login.startsWith('UC') && login.length === 24) {
				return /^UC[a-zA-Z0-9_-]{22}$/.test(login);
			}
			return /^[a-zA-Z0-9_.-]{1,50}$/.test(login);
		},
		caseSensitive: true,
		apiPattern: /^@?[\p{L}\p{M}\p{N}_-][\p{L}\p{M}\p{N}_.-]*$/u,
		// Handles can change, the channel ID can't
		pathById: true,
		url: (login) =>
			/^UC[\w-]{22}$/.test(login)
				? `https://youtube.com/channel/${login}`
				: `https://youtube.com/@${login.replace(/^@/, '')}`,
		searchOrder: 2
	},

	images: {
		sizes: { emote: [24, 48, 96] },
		blockedHosts: /^https?:\/\/yt3\.(?:ggpht|googleusercontent)\.com\//i,
		noCors: ['emote', 'badge']
	}
});
