export interface BTTVEmote {
	message?: string;
	id: string;
	code: string;
	imageType: ImageType;
	animated: boolean;
	createdAt: Date;
	updatedAt: Date;
	global: boolean;
	live: boolean;
	sharing: boolean;
	approvalStatus: 'APPROVED' | 'AUTO_APPROVED';
	attribution?: string;
	user: BTTVChannel;
	modifier?: boolean;
}

type ImageType = 'png' | 'gif';

export interface BTTVGlobals {
	id: string;
	code: string;
	imageType: ImageType;
	animated: boolean;
	userId?: string;
	user?: BTTVChannel;
	modifier: boolean;
	width?: number;
	height?: number;
}

export interface BTTVUser {
	id: string;
	name?: string;
	displayName?: string;
	providerId?: string;
	bots: string[];
	avatar?: string;
	/** The ID of the user for the default set */
	primaryEmoteSetId?: string | null;
	channelEmotes: BTTVGlobals[];
	sharedEmotes: BTTVGlobals[];
}

/** Sets a user adds to the default one, whose ID is the one of the user */
export interface BTTVSetInfo {
	id: string;
	name?: string | null;
	/** ID of its owner */
	user: string;
}

export interface BTTVSet extends BTTVSetInfo {
	sharedEmotes: BTTVGlobals[];
}

export interface BTTVChannels {
	message?: string;
	id: string;
	user: BTTVChannel;
}

export interface BTTVChannel {
	id: string;
	name: string;
	displayName: string;
	providerId: string;
	avatar: string;
}
