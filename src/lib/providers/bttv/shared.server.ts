import type { BTTVGlobals, BTTVUser } from './types';
import type { Emotes } from '#lib/types/common.ts';

import { compareName } from '#lib/utils/index.ts';
import { objectIdDate } from '#lib/utils/ids.ts';
import { config } from '#lib/server/config.ts';

export const API = 'https://api.betterttv.net/3';

/** Sets besides the default one are only shown to who manages them */
export const hasToken = !!config.auth.betterttv;

export const options = {
	headers: {
		Origin: 'https://betterttv.com',
		Referer: 'https://betterttv.com/',
		...(config.auth.betterttv && { Authorization: `Bearer ${config.auth.betterttv}` })
	}
};

export const zeroWidthEmotes = [
	'567b5b520e984428652809b6', // SoSnowy
	'5849c9a4f52be01a7ee5f79d', // IceCold
	'58487cc6f52be01a7ee5f205', // SantaHat
	'5849c9c8f52be01a7ee5f79e', // TopHat
	'567b5dc00e984428652809bd', // ReinDeer
	'567b5c080e984428652809ba', // CandyCane
	'5e76d399d6581c3724c0f0b8', // cvMask
	'5e76d338d6581c3724c0f0b2' // cvHazmat
];

export const emoteImage = (emoteId: string, scale = 3): string =>
	`https://cdn.betterttv.net/emote/${emoteId}/${scale}x.webp`;

export const emoteFlags = (
	emote: Pick<BTTVGlobals, 'animated' | 'id'>
): Pick<Emotes, 'animated' | 'createdAt' | 'zero_width'> => ({
	zero_width: zeroWidthEmotes.includes(emote.id),
	animated: !!emote.animated,
	createdAt: objectIdDate(emote.id)
});

export function transformEmotes(
	data: Partial<Pick<BTTVUser, 'channelEmotes' | 'sharedEmotes'>>
): Emotes[] {
	const allEmotes = [
		...(Array.isArray(data.channelEmotes) ? data.channelEmotes : []),
		...(Array.isArray(data.sharedEmotes) ? data.sharedEmotes : [])
	];

	return allEmotes.map((emote) => ({
		id: emote.id,
		name: emote.code,
		owner: emote.user ? compareName(emote.user.name, emote.user.displayName) : null,
		image: emoteImage(emote.id),
		...emoteFlags(emote),
		provider: 'bttv'
	}));
}
