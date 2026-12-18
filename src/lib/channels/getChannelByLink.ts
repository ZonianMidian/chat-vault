import type { ChannelInfo } from '#lib/providers/types.ts';
import type { ProviderId } from '#lib/providers/index.ts';

import { providers } from '#lib/providers/index.ts';
import UrlPattern from 'url-pattern';

interface ChannelMatch {
	platform: ProviderId;
	username: string;
}

const regexpOptions = {
	segmentValueCharset: 'a-zA-Z0-9._~@%-'
};

interface Platform {
	id: ProviderId;
	info: ChannelInfo;
	patterns: UrlPattern[];
	reserved: Set<string>;
}

const platforms: Platform[] = providers.flatMap(({ id, channel }) =>
	channel
		? {
				id,
				info: channel,
				patterns: channel.paths.map((path) => new UrlPattern(path, regexpOptions)),
				reserved: new Set(channel.reserved)
			}
		: []
);

const isValidUsername = (username: string, { info, reserved }: Platform): boolean =>
	!!username && !reserved.has(username.toLowerCase()) && info.isLogin(username);

function extractChannelInfo(url: string): ChannelMatch | null {
	try {
		if (!/^[a-zA-Z]+:\/\//.test(url)) {
			url = `https://${url}`;
		}

		const parsedUrl = new URL(url);
		const hostname = parsedUrl.hostname.toLowerCase();

		for (const platform of platforms) {
			const { info } = platform;
			if (!info.hosts.some((host) => hostname === host || hostname.endsWith(`.${host}`))) {
				continue;
			}

			for (const pattern of platform.patterns) {
				const username = pattern.match(parsedUrl.pathname)?.username;

				if (username && isValidUsername(username, platform)) {
					return {
						platform: platform.id,
						username: info.caseSensitive ? username : username.toLowerCase()
					};
				}
			}
		}
	} catch {
		return null;
	}

	return null;
}

export function isLink(text: string): boolean {
	try {
		new URL(text);
		return true;
	} catch {
		return /^(https?:\/\/)?([\w-]+(\.[\w-]+)+)(\/.*)?$/i.test(text.trim());
	}
}

export function getChannelByLink(urlString: string): string | null {
	const channelInfo = extractChannelInfo(urlString);
	return channelInfo ? `/channel/${channelInfo.platform}/${channelInfo.username}` : null;
}

export function getChannelInfo(urlString: string): ChannelMatch | null {
	return extractChannelInfo(urlString);
}
