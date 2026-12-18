export interface PotatResponse<T> {
	data?: T[];
	errors?: { message?: string }[] | { message?: string };
	pagination?: { cursor?: string | null; hasNextPage?: boolean };
	statusCode?: number;
}

/** `GET /emotes/stats?id=<twitch channel id>`, sorted by count */
export interface PotatChannelEmote {
	emote_id: string;
	emote_name: string;
	emote_alias: string;
	provider: PotatProvider;
	count: string;
	url: string;
}

/** `GET /twitch/badges`: Twitch global badges and how many users PotatBotat saw with them */
export interface PotatBadge {
	badge: string;
	version: number | string;
	name: string;
	url: string;
	user_count: number;
	percentage: number;
}

export type PotatProvider = 'TWITCH' | 'STV' | 'BTTV' | 'FFZ' | 'EMOJI';
