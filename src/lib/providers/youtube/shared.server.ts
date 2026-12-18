import type { User } from '#lib/types/common.ts';

import { stringAt } from './json.server';

export const ORIGIN = 'https://www.youtube.com';

export const CHANNEL_ID = /^UC[\w-]{22}$/;

export const GLOBAL_EMOJIS = 'UCkszU2WH9gy1mb0dV-11UJg';

export const YOUTUBE_CHANNEL = 'UCBR8-60-B28hp2BmDPdntcQ';

export const COMMENT_VIDEOS = 3;

export const HOUR = 60 * 60;

export const DAY = 24 * HOUR;

export const youtubeOwner: User = {
	id: YOUTUBE_CHANNEL,
	avatar: 'https://yt3.ggpht.com/Bg5wS82KGryRmcsn1YbPThtbXoTmj2XJ9_7LmuE2RF6wbKJBkovfRypbSz6UD3gEu_nHiwGZtQ=s300',
	source: 'https://youtube.com/@YouTube',
	username: 'YouTube',
	platform: 'youtube'
};

export const channelUrl = (channelId: string): string => `https://youtube.com/channel/${channelId}`;

const image = (id: string, options: string): string => `https://yt3.ggpht.com/${id}=${options}`;

export const imageId = (url: string): string | null =>
	url.match(/^(?:https?:)?\/\/yt3\.(?:ggpht|googleusercontent)\.com\/(.+?)(?:=[^=/]*)?$/)?.[1] ??
	null;

export const emoteImage = (emoteId: string, size: number): string => image(emoteId, `s${size}-c`);

export const badgeImage = (badgeId: string, size: number): string => image(badgeId, `s${size}-c-k`);

export const absolute = (url: string | undefined): string | null =>
	url ? (url.startsWith('//') ? `https:${url}` : url) : null;

export const largest = (sources: unknown): string | null =>
	Array.isArray(sources) ? absolute(stringAt(sources.at(-1), 'url')) : null;

export const toDate = (value: string | number | undefined): Date | null => {
	if (!value) return null;

	const date = new Date(value);
	return Number.isNaN(date.getTime()) ? null : date;
};

export function parseCount(text: string | undefined): number {
	const match = text?.match(/([\d.,]+)\s*([KMB])?/i);
	if (!match) return 0;

	const scale = { K: 1e3, M: 1e6, B: 1e9 }[match[2]?.toUpperCase() ?? ''] ?? 1;
	return Math.round(Number(match[1].replace(/,/g, '')) * scale);
}

export interface ChannelBasics {
	id: string;
	name: string;
	description: string | null;
	source: string;
	avatar: string;
	banner: string | null;
	followers: number;
	createdAt: Date | null;
	verified: boolean;
}

export interface Alternative {
	name: string;
	resolveId(name: string): Promise<string | null>;
	channel(channelId: string): Promise<ChannelBasics | null>;
	search(query: string, limit: number): Promise<User[]>;
}
