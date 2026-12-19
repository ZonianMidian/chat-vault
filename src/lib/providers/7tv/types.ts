/** 7TV GraphQL v4 (https://7tv.io/v4/gql) */

export type STVPlatform = 'TWITCH' | 'DISCORD' | 'GOOGLE' | 'KICK' | 'X';

export interface STVConnection {
	platform: STVPlatform;
	platformId: string;
	platformUsername: string;
	platformDisplayName: string;
	platformAvatarUrl?: string | null;
}

export interface STVUser {
	id: string;
	mainConnection: STVConnection | null;
	connections?: STVConnection[];
}

export interface STVEmoteFlags {
	publicListed: boolean;
	private: boolean;
	animated: boolean;
	defaultZeroWidth: boolean;
}

export interface STVEmote {
	id: string;
	defaultName: string;
	tags?: string[];
	deleted?: boolean;
	flags: STVEmoteFlags;
	owner: STVUser | null;
	attribution?: { user: STVUser | null }[];
}

export interface STVSetEmote {
	id: string;
	alias: string;
	flags: { zeroWidth: boolean };
	emote: STVEmote | null;
}

export interface STVSet {
	id: string;
	name: string;
	kind?: 'NORMAL' | 'PERSONAL' | 'GLOBAL' | 'SPECIAL';
	tags?: string[];
	owner?: STVUser | null;
	emotes: { totalCount: number; items: STVSetEmote[] };
}

export interface STVChannels {
	totalCount: number;
	items: STVUser[];
}

export interface STVSearchEmote {
	id: string;
	defaultName: string;
	deleted: boolean;
	flags: {
		animated: boolean;
		defaultZeroWidth: boolean;
	};
	owner: {
		id: string;
		mainConnection: {
			platformUsername: string;
			platformDisplayName: string;
		} | null;
	} | null;
}

export interface STVSearch {
	emotes: {
		search: {
			items: STVSearchEmote[];
			totalCount: number;
			pageCount: number;
		};
	};
}

/** 7TV GraphQL v3, only for YouTube connections */
export interface STVLegacyConnection {
	id: string;
	platform: 'TWITCH' | 'KICK' | 'DISCORD' | 'YOUTUBE';
	username: string;
	display_name: string;
	emote_set_id: string;
}

export interface STVLegacyUser {
	id: string;
	username: string;
	display_name: string;
	avatar_url: string;
	connections: STVLegacyConnection[];
	emote_sets: {
		id: string;
		name: string;
		emotes:
			| {
					id: string;
					name: string;
					flags: number;
					data: {
						flags?: number;
						animated?: boolean;
						listed?: boolean;
						owner?: { id: string; username: string; display_name: string };
					};
			  }[]
			| null;
	}[];
}
