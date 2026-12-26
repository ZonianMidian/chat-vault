import type { User } from '#lib/types/common.ts';
import type { KickEmotes } from './types';

import { request } from '#lib/server/http.ts';

export const getAvatar = (id: number): string =>
	`https://kick.com/img/default-profile-pictures/default-avatar-${(id % 6) + 1}.webp`;

export const kickOwner: User = {
	id: '6843639',
	avatar: 'https://files.kick.com/images/user/6937907/profile_image/conversion/80a89cbd-7052-49cd-b710-16778899bd86-fullsize.webp',
	source: 'https://kick.com/Kick',
	username: 'Kick',
	platform: 'kick'
};

/** `Last-Modified` of a file, `undefined` when it can't be reached */
export async function uploadDate(url: string): Promise<string | null | undefined> {
	const res = await request(url, { method: 'HEAD', timeout: 5000 }).catch(() => null);
	if (!res?.ok) return undefined;

	const modified = Date.parse(res.headers.get('last-modified') ?? '');
	return Number.isNaN(modified) ? null : new Date(modified).toISOString();
}

export const emoteImage = (id: string | number): string =>
	`https://files.kick.com/emotes/${id}/fullsize`;

export const subBadgeImage = (id: string | number): string =>
	`https://files.kick.com/channel_subscriber_badges/${id}/original`;

export function channelEmotes(data: KickEmotes[]): KickEmotes[] {
	return data.filter((group) => group.emotes && group.user_id);
}

/** `SunsetWheel_vip` -> `Sunset Wheel Vip`, for badges newer than the bundled names */
export const readableName = (id: string): string =>
	id
		.replace(/([a-z\d])([A-Z])/g, '$1 $2')
		.replace(/[_-]+/g, ' ')
		.replace(/(^| )[a-z]/g, (letter) => letter.toUpperCase());
