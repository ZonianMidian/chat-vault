import type { Set } from '#lib/types/common.ts';
import type { FFZSet } from './types';

import { ProviderError, requestJson } from '#lib/server/http.ts';
import { transformEmotes, setName, API } from './shared.server';
import { compareName } from '#lib/utils/index.ts';

export async function getFFZSet(setId: string): Promise<Set> {
	const source = '[FrankerFaceZ] Set';
	const url = `${API}/v2/collection/${encodeURIComponent(setId)}?per_page=200`;

	const data = await requestJson<FFZSet>(source, url);

	if (!data?.collection || !data.emotes) {
		throw new ProviderError(source, 404);
	}

	const pages = await Promise.all(
		Array.from(
			{ length: Math.max(0, data.pages - 1) },
			async (_, i) => (await requestJson<FFZSet>(source, `${url}&page=${i + 2}`)).emotes ?? []
		)
	);

	const set = data.collection;

	return {
		id: setId.toString(),
		name: setName(set.title),
		subtitle: null,
		global: set.type === 'global',
		tags: [],
		source: `https://frankerfacez.com/channel/${set.owner.name}`,
		provider: 'ffz',
		owner: {
			id: set.owner.provider_id,
			username: compareName(set.owner.name, set.owner.display_name),
			avatar: `https://cdn.frankerfacez.com/avatar/${set.owner.provider}/${set.owner.provider_id}`,
			source: `https://frankerfacez.com/channel/${set.owner.name}`,
			platform: 'twitch'
		},
		emotes: transformEmotes([...data.emotes, ...pages.flat()])
	};
}
