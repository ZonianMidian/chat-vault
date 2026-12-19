import type { Channels, Badges } from '#lib/types/common.ts';

import { twitchUserPage } from '#lib/providers/twitch/users.server.ts';
import { ProviderError, requestJson } from '#lib/server/http.ts';
import { policies, cached } from '#lib/server/cache.ts';
import { API } from './shared.server';

interface FFZBadges {
	badges: {
		id: number;
		title: string;
		color: string | null;
		urls: Record<string, string>;
	}[];
	users: Record<string, number[]>;
}

async function catalog() {
	const source = '[FrankerFaceZ] Global Badges';
	const data = await requestJson<FFZBadges>(source, `${API}/v1/badges/ids`);
	if (!Array.isArray(data?.badges) || !data.badges.length || !data.users)
		throw new ProviderError(source, 502);

	return data.badges.map((badge) => {
		if (!Number.isInteger(badge?.id) || !badge.title) throw new ProviderError(source, 502);
		const { id, title, color, urls } = badge;
		const users = data.users[id];
		const images = Object.values(urls ?? {}).filter(
			(url) => typeof url === 'string' && url.startsWith('https://')
		);
		const image = images.at(-1);
		if (!image || (users != null && !Array.isArray(users)))
			throw new ProviderError(source, 502);

		const ids = users && [...new Set(users.map(String))];
		const item: Badges = {
			id: String(id),
			title,
			version: '',
			provider: 'ffz',
			type: 'GLOBALS',
			description: null,
			image,
			images,
			animated: false,
			color: color ?? undefined,
			uses: ids?.length
		};
		return { badge: item, ids };
	});
}

const badges = () => cached('source:ffz:badges', policies.globals, catalog);

export async function getFFZGlobalBadges(): Promise<Badges[]> {
	return (await badges()).map(({ badge }) => badge);
}

export async function getFFZBadgeUsers(id: string, page: number): Promise<Channels> {
	const entry = (await badges()).find(({ badge }) => badge.id === id);
	if (!entry) throw new ProviderError('[FrankerFaceZ] Badge', 404);
	return twitchUserPage('ids', entry.ids ?? [], page);
}
