import type { Paint } from '#lib/types/common.ts';
import type { PaintContext } from './context';

import { getTwitchUser } from '#lib/providers/twitch/emotes.server.ts';
import { paintMotion } from '../metadata/files';
import { policies, cached } from '../cache';
import { ProviderError } from '../http';

/** Paint details come from the global catalog, owned by the provider's account or the creator */
export function globalPaintById(provider: string, twitchOwnerId?: string) {
	return async (id: string, { globals }: PaintContext): Promise<Paint> => {
		const paint = globals.find((item) => item.provider === provider && item.id === id);
		if (!paint) {
			const available = globals.some((item) => item.provider === provider);
			throw new ProviderError(`[${provider}] Paint`, available ? 404 : 503);
		}

		const animated = paintMotion(paint);
		const owner = twitchOwnerId
			? await cached(`source:twitch:user:id:${twitchOwnerId}`, policies.static, () =>
					getTwitchUser(twitchOwnerId, true)
				).catch(() => null)
			: (paint.creator ?? null);

		return {
			id,
			provider,
			name: paint.title,
			style: paint.style,
			description: paint.description ?? null,
			tags: paint.tags,
			animated: await animated,
			uses: paint.uses,
			createdAt: paint.createdAt ? new Date(paint.createdAt) : null,
			global: true,
			owner,
			artists: paint.artists,
			source: null
		};
	};
}
