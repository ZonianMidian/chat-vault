import type { ChannelProvider, Set } from '#lib/types/common.ts';
import type { UsagePage } from '#lib/utils/usage.ts';
import type { JilTVSet } from './types';

import { transformEntries, transformUser, entryFields, userFields, gql } from './shared.server';
import { ProviderError } from '#lib/server/http.ts';

const setFields = `
	id name tags
	owner { ${userFields} }
	emotes { ${entryFields} }`;

function transformSet(source: string, set: JilTVSet): Set {
	if (!set?.id || !set.name || !set.owner?.id || !Array.isArray(set.tags))
		throw new ProviderError(source, 502);
	return {
		id: set.id,
		name: set.name.endsWith("'s Emotes") ? null : set.name,
		subtitle: null,
		tags: set.tags,
		owner: transformUser(source, set.owner),
		source: `https://jiltv.app/sets/${set.id}`,
		provider: 'jiltv',
		emotes: transformEntries(source, set.emotes)
	};
}

export async function getJilTVSet(id: string): Promise<Set> {
	const source = '[JilTV] Set';
	const { emoteSet, globalEmoteSets } = await gql<{
		emoteSet: JilTVSet | null;
		globalEmoteSets?: { id: string }[];
	}>(
		source,
		`query EmoteSet($id: ID!) {
			emoteSet(id: $id) { ${setFields} }
			globalEmoteSets { id }
		}`,
		{ id }
	);
	if (emoteSet === null) throw new ProviderError(source, 404);
	return {
		...transformSet(source, emoteSet),
		global: !!globalEmoteSets?.some((set) => set.id === emoteSet.id)
	};
}

type Platform = 'TWITCH' | 'KICK' | 'YOUTUBE';

interface JilTVChannel {
	activeSet: { id: string } | null;
	owner: { emoteSets: JilTVSet[] };
}

async function channelSets(id: string, platform: Platform) {
	const source = '[JilTV] User';
	const { channelByPlatform } = await gql<{
		channelByPlatform: JilTVChannel | null;
	}>(
		source,
		`query UserEmotes($platform: Platform!, $id: String!) {
			channelByPlatform(platform: $platform, platformId: $id) {
				activeSet { id }
				owner { emoteSets { ${setFields} } }
			}
		}`,
		{ platform, id }
	);
	if (channelByPlatform === null) return null;
	if (
		!Array.isArray(channelByPlatform?.owner?.emoteSets) ||
		(channelByPlatform.activeSet !== null && !channelByPlatform.activeSet?.id)
	)
		throw new ProviderError(source, 502);
	return channelByPlatform;
}

export async function getJilTVEmotes(id: string, platform: Platform): Promise<ChannelProvider> {
	const source = '[JilTV] User';
	const channel = await channelSets(id, platform);
	if (!channel) throw new ProviderError(source, 404);
	const activeId = channel.activeSet?.id;
	const sets = channel.owner.emoteSets.map((set) => ({
		...transformSet(source, set),
		mainSet: set.id === activeId
	}));
	if (activeId && !sets.some((set) => set.mainSet)) {
		sets.push({ ...(await getJilTVSet(activeId)), mainSet: true });
	}
	if (!sets.length) throw new ProviderError(source, 404);
	return { provider: 'jiltv', bots: [], sets };
}

interface JilTVUsage {
	emoteSetUsage: { entries: { emoteId: string; count: number }[] };
}

export async function getJilTVUsage(id: string): Promise<UsagePage> {
	const source = '[JilTV] Usage';
	const set = (await channelSets(id, 'TWITCH'))?.activeSet;
	if (!set) return { counts: {}, more: false };
	const { emoteSetUsage } = await gql<JilTVUsage>(
		source,
		`query EmoteUsage($id: ID!) {
			emoteSetUsage(setId: $id, days: 30) { entries { emoteId count } }
		}`,
		{ id: set.id }
	);
	if (
		!Array.isArray(emoteSetUsage?.entries) ||
		emoteSetUsage.entries.some((entry) => !entry?.emoteId || !Number.isInteger(entry.count))
	)
		throw new ProviderError(source, 502);
	return {
		counts: Object.fromEntries(
			emoteSetUsage.entries.map(({ emoteId, count }) => [emoteId, count])
		),
		more: false
	};
}
