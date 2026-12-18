import type { ChannelProvider } from '#lib/types/common.ts';

import { withoutChannelCount, type LateUsage, channelUsage } from '../metadata/usage';
import { withProviderCounts } from '#lib/utils/usage.ts';
import { providers } from '../providers';
import { ProviderError } from '../http';
import { log } from '../logger';

export async function fetchChannelEmotes(
	channelId: string,
	platform: string,
	late?: LateUsage
): Promise<ChannelProvider[]> {
	const results = await Promise.all(
		providers.map(async ({ id, channelEmotes }) => {
			const fetcher =
				channelEmotes && Object.hasOwn(channelEmotes, platform)
					? channelEmotes[platform]
					: null;
			if (!fetcher) return null;
			try {
				const [result, usage] = await Promise.all([
					fetcher(channelId),
					channelUsage(platform, channelId, id, undefined, late)
				]);
				late?.show(
					id,
					result.sets.flatMap((set) => set.emotes.map((emote) => emote.id))
				);
				return withProviderCounts(
					{
						...result,
						// Channel counts stay on emote pages (7TV rate-limits them)
						sets: result.sets.map((set) => ({
							...set,
							emotes: set.emotes.map(withoutChannelCount)
						}))
					},
					usage
				);
			} catch (err) {
				if (!(err instanceof ProviderError && err.status === 404))
					log.error(
						'Channel',
						`Could not get the ${id} emotes of ${platform}/${channelId}`,
						err
					);
				return null;
			}
		})
	);
	return results.filter((result) => result !== null);
}
