import type { Paints, Badges, Emotes } from '#lib/types/common.ts';
import type { Translator } from '#lib/server/i18n.ts';
import type { Data } from '../sources/supibot/types';
import type { GlobalRecord } from './types';

export interface EmoteContext {
	global: Emotes | null;
	/** Set when it is one of the provider's `specialEmotes` */
	special?: Emotes | null;
	origins: Data[];
	/** Its record, when it was a global or special emote and no longer is */
	removed?: GlobalRecord | null;
}

export interface BadgeContext {
	i18n: Translator;
	globals: Badges[];
}

export interface PaintContext {
	globals: Paints[];
}

export interface RelatedBadges {
	badge: Badges | null;
	related: Badges[];
}

export function findGlobalBadge(
	globals: Badges[],
	badgeId: string,
	badgeVersion: string,
	provider: string,
	includeSelf = false
): RelatedBadges {
	if (!badgeId || !badgeVersion || !provider) {
		return { badge: null, related: [] };
	}

	const badge =
		globals.find(
			(item) =>
				item.id === badgeId && item.version === badgeVersion && item.provider === provider
		) ?? null;

	const related = globals
		.filter((item) => item.id === badgeId && (includeSelf || item.version !== badgeVersion))
		.sort((a, b) => Number(b.provider === provider) - Number(a.provider === provider));

	return { badge, related };
}
