import type { PageRequest, SearchPage } from '#lib/server/emotes/pages.ts';
import type { EmoteSearchOptions } from '#lib/emotes/search.ts';
import type { User } from '#lib/types/common.ts';
import type { TwitchUser } from './types';

import { twitchGql } from '#lib/server/sources/twitch/index.ts';
import { ProviderError, request } from '#lib/server/http.ts';
import { compareName } from '#lib/utils/index.ts';
import { SEARCH_USERS } from './queries.server';
import { emoteImage } from './shared.server';

interface PotatEmoteSearch {
	data?: { id: string; name: string; format: 'STATIC' | 'ANIMATED'; url: string }[];
	errors?: { message: string }[];
	pagination?: { cursor: string | null; hasNextPage: boolean };
}

export async function searchTwitchEmotes(
	options: EmoteSearchOptions,
	page: PageRequest
): Promise<SearchPage> {
	const source = '[Twitch] Search';
	const query = options.query.trim();
	if (!query) return { emotes: [], next: null };

	const url = new URL('https://api.potat.app/twitch/emotes/search');
	url.searchParams.set(options.exact ? 'matches' : 'includes', query);
	url.searchParams.set('case', 'false');
	url.searchParams.set('first', String(Math.min(page.count, 100)));
	if (options.format !== 'all') url.searchParams.set('format', options.format);
	if (page.cursor) url.searchParams.set('after', page.cursor);

	let res: Response;
	try {
		res = await request(url);
	} catch {
		throw new ProviderError(source, 503);
	}

	const body = (await res.json().catch(() => null)) as PotatEmoteSearch | null;

	if (
		res.status === 404 &&
		Array.isArray(body?.errors) &&
		body.errors.some((e) => /no emotes found/i.test(e?.message))
	) {
		return { emotes: [], next: null };
	}
	if (
		!res.ok ||
		!Array.isArray(body?.data) ||
		body.data.some((item) => !item?.id || typeof item.name !== 'string')
	) {
		throw new ProviderError(source, res.ok ? 502 : res.status);
	}

	return {
		next: (body.pagination?.hasNextPage && body.pagination.cursor) || null,
		emotes: body.data.map((emote) => ({
			id: emote.id,
			name: emote.name,
			image: emoteImage(emote.id),
			owner: null,
			animated: emote.format === 'ANIMATED',
			createdAt: null,
			provider: 'twitch'
		}))
	};
}

export async function searchTwitchChannel(search: string, limit = 50): Promise<User[]> {
	const source = '[Twitch] Channels';
	const searchData = (
		await twitchGql<{ searchUsers?: { edges?: { node: TwitchUser }[] } | null }>(
			source,
			SEARCH_USERS,
			{ userQuery: search, limit: Math.min(Math.max(Math.trunc(limit) || 50, 1), 100) }
		)
	).searchUsers?.edges;

	if (!searchData) {
		throw new ProviderError(source, 404);
	}

	if (
		!Array.isArray(searchData) ||
		searchData.some((edge) => !edge?.node?.login || !edge.node.id)
	)
		throw new ProviderError(source, 502);
	return searchData.map(({ node: user }) => ({
		id: user.id,
		platform: 'twitch',
		avatar: user.profileImageURL,
		source: `https://twitch.tv/${user.login}`,
		username: compareName(user.login, user.displayName),
		followers: user.followers?.count ?? null
	}));
}
