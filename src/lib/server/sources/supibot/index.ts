import type { OriginData, Origin, Data } from './types';

import { resolveProvider, canonicalId } from '#lib/providers/index.ts';
import { ProviderError, requestJson } from '#lib/server/http.ts';
import { policies, cached } from '#lib/server/cache.ts';
import { log } from '#lib/server/logger.ts';

const getOriginType = (type: string): string | null => {
	switch (type) {
		case 'Bits':
			return 'BITS_BADGE_TIERS';
		case 'Sub':
			return 'SUBSCRIPTIONS';
		case 'Global':
			return 'GLOBALS';
		case 'Follower':
			return 'FOLLOWER';
		default:
			return null;
	}
};

function normalize(item: OriginData): Data {
	const emoteId = item.emoteId ?? item.emoteID ?? null;
	// `type` reads like "Twitch - Sub": provider first, origin last
	const type = (item.type ?? '').split(' ');
	const provider = type[0].toLowerCase();
	const known = resolveProvider(provider);

	return {
		ID: item.ID,
		// Older entries can use a legacy ID format, e.g. 7TV v2 ObjectIds
		emoteID: emoteId && known ? canonicalId(known, emoteId) : emoteId,
		name: item.name,
		type: provider,
		origin: getOriginType(type.at(-1) ?? ''),
		tier: item.tier ? Number(item.tier) : null,
		text: item.text,
		notes: item.notes,
		emoteAdded: item.emoteAdded,
		emoteDeleted: item.emoteDeleted,
		artist: item.authorName ?? item.artist ?? null,
		reporter: item.reporterName ?? item.reporter ?? null,
		url: item.url
	};
}

export async function getOrigins(): Promise<Data[]> {
	try {
		return await cached('source:supibot:origins', policies.origins, async () => {
			const source = '[Supibot] Origins';
			const json = await requestJson<Origin>(
				source,
				'https://supinic.com/api/data/origin/list',
				{ timeout: 30000 }
			);
			if (!Array.isArray(json?.data)) throw new ProviderError(source, 502);

			return json.data
				.filter((item) => typeof item === 'object' && item !== null)
				.map(normalize);
		});
	} catch (err) {
		log.error('Supibot', 'Origins are unavailable, continuing without them', err);
		return [];
	}
}

export function findOrigin(origins: Data[], emoteId: string, type: string): Data | null {
	return origins.find((item) => item.emoteID === emoteId && item.type === type) ?? null;
}
