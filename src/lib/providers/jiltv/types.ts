export interface JilTVUser {
	id: string;
	username: string;
	displayName: string;
	avatarUrl: string | null;
	connections: {
		platform: string;
		platformId: string;
		login: string;
		displayName: string;
		avatarUrl: string | null;
		primary: boolean;
	}[];
}

export interface JilTVImage {
	id: string;
	name: string;
	host: string;
	nsfw: boolean;
	animated: boolean;
	zeroWidth: boolean;
}

export interface JilTVEntry extends JilTVImage {
	emote: {
		owner: Pick<JilTVUser, 'username' | 'displayName'>;
		createdAt: string;
		listed: boolean;
		channelCount?: number;
	};
}

export interface JilTVEmote extends JilTVImage {
	createdAt: string;
	listed: boolean;
	private: boolean;
	owner: JilTVUser;
	tags: string[];
	attributions: { role: string; user: JilTVUser }[];
	channelCount: number;
}

export interface JilTVSet {
	id: string;
	name: string;
	tags: string[];
	owner: JilTVUser;
	emotes: JilTVEntry[];
}

export interface JilTVBadge {
	id: string;
	name: string;
	description: string | null;
	imageUrl: string;
	ownerCount: number;
	createdAt: string;
	creator: JilTVUser | null;
	designers: JilTVUser[];
}
