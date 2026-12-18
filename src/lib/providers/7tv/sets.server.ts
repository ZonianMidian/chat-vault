import type { Set } from '#lib/types/common.ts';
import type { STVSet } from './types';

import {
	transformSetEmotes,
	setEmoteFields,
	transformUser,
	userFields,
	SET_PAGE,
	setName,
	gql
} from './shared.server';
import { ProviderError } from '#lib/server/http.ts';

export async function get7TVSet(setId: string): Promise<Set> {
	const source = '[7TV] Set';
	const data = (
		await gql<{ emoteSets: { emoteSet: STVSet | null } }>(
			source,
			'EmoteSet',
			`query EmoteSet($id: Id!, $perPage: Int!) {
				emoteSets {
					emoteSet(id: $id) {
						id
						name
						tags
						owner {${userFields}
						}
						emotes(page: 1, perPage: $perPage) {
							totalCount
							items {${setEmoteFields}
							}
						}
					}
				}
			}`,
			{ id: setId, perPage: SET_PAGE }
		)
	).emoteSets?.emoteSet;

	if (!data) {
		throw new ProviderError(source, 404);
	}

	if (!data.id || typeof data.name !== 'string') throw new ProviderError(source, 502);
	return {
		id: data.id,
		name: setName(data.name),
		subtitle: null,
		tags: data.tags ?? [],
		owner: transformUser(data.owner),
		source: `https://7tv.app/emote-sets/${setId}`,
		provider: '7tv',
		emotes: transformSetEmotes(data.emotes?.items)
	};
}
