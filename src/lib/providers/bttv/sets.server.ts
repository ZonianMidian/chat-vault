import type { Set } from '#lib/types/common.ts';
import type { BTTVUser } from './types';

import { twitchAvatar } from '#lib/server/sources/twitch/index.ts';
import { ProviderError, requestJson } from '#lib/server/http.ts';
import { transformEmotes, options, API } from './shared.server';
import { compareName } from '#lib/utils/index.ts';

export async function getBTTVSet(setId: string): Promise<Set> {
	const source = '[BetterTTV] Set';
	const data = await requestJson<BTTVUser>(
		source,
		`${API}/users/${encodeURIComponent(setId)}`,
		options
	);

	if (!data) {
		throw new ProviderError(source, 404);
	}

	const userName =
		data.name && data.displayName ? compareName(data.name, data.displayName) : 'BetterTTV';

	return {
		id: data.id,
		name: null,
		subtitle: null,
		tags: [],
		source: `https://betterttv.net/users/${data.id}`,
		provider: 'bttv',
		owner: {
			id: data.providerId,
			username: userName,
			avatar: (data.providerId && (await twitchAvatar({ id: data.providerId }))) || '',
			source: `https://betterttv.net/users/${data.id}`,
			platform: 'twitch'
		},
		emotes: transformEmotes(data)
	};
}
