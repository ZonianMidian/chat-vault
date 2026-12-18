import type { Emote as FFZEmoticon } from './types';
import type { Emotes } from '#lib/types/common.ts';

import { compareName, toIsoDate } from '#lib/utils/index.ts';

export const API = 'https://api.frankerfacez.com';

export const emoteImage = (
	emote: { animated?: FFZEmoticon['animated']; id: number | string },
	scale = 4
): string =>
	`https://cdn.frankerfacez.com/emoticon/${emote.id}${emote.animated ? '/animated' : ''}/${scale}`;

export function transformEmotes(emotes: FFZEmoticon[]): Emotes[] {
	return emotes.map((emote) => ({
		id: emote.id.toString(),
		name: emote.name,
		image: emoteImage(emote),
		owner: compareName(emote.owner.name, emote.owner.display_name),
		zero_width: !!emote.modifier,
		animated: !!emote.animated,
		approved: emote.status === 1,
		createdAt: toIsoDate(emote.created_at),
		channelCount: emote.usage_count ?? emote.use_count ?? null,
		provider: 'ffz'
	}));
}

export const setName = (title: string): string | null =>
	title.startsWith('Channel:') ? null : title;
