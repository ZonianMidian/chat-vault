import type { Badge } from '#lib/types/common.ts';
import type { BadgeContext } from './context';

import { getTwitchUser } from '#lib/providers/twitch/emotes.server.ts';
import { imageAnimated } from '#lib/server/metadata/files.ts';
import { getProvider } from '#lib/providers/index.ts';
import { policies, cached } from '../cache';
import { ProviderError } from '../http';

/** Unversioned badges whose full details come from the global catalog */
export function globalBadgeById(provider: string, twitchOwnerId?: string) {
	return async (id: string, { globals }: BadgeContext): Promise<Badge> => {
		const badge = globals.find((item) => item.provider === provider && item.id === id);
		if (!badge) {
			const available = globals.some((item) => item.provider === provider);
			throw new ProviderError(`[${provider}] Badge`, available ? 404 : 503);
		}

		const animated =
			badge.animated ??
			(getProvider(provider)?.detectMotion?.includes('badge')
				? imageAnimated(badge.image)
				: undefined);
		const owner = twitchOwnerId
			? await cached(`source:twitch:user:id:${twitchOwnerId}`, policies.static, () =>
					getTwitchUser(twitchOwnerId, true)
				).catch(() => null)
			: (badge.creator ?? null);

		return {
			id,
			provider,
			name: badge.title,
			version: badge.version,
			description: badge.description,
			images: badge.images ?? [badge.image],
			animated: await animated,
			color: badge.color,
			tags: badge.tags,
			uses: badge.uses,
			createdAt: badge.createdAt ? new Date(badge.createdAt) : null,
			global: true,
			type: 'GLOBALS',
			owner,
			artists: badge.artists,
			source: null,
			setId: null,
			related: { total: 0, list: [] }
		};
	};
}
