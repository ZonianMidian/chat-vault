import { fetchChannels } from '#lib/server/emotes/fetchChannels.ts';
import { getServerProvider } from '#lib/server/providers/index.ts';
import { channelUsagePage } from '#lib/server/metadata/usage.ts';
import { resolveEmote } from '#lib/server/emotes/fetchEmote.ts';
import { RequestError } from '#lib/server/http.ts';
import { USAGE_PAGES } from '#lib/utils/usage.ts';
import { identifier, provider } from './params';

function pageNumber(query: URLSearchParams): number {
	const page = query.get('page') ?? '1';
	if (!/^[1-9]\d{0,5}$/.test(page)) throw new RequestError(400, 'status.400');
	return Number(page);
}

function cosmeticUsers(kind: 'badgeUsers' | 'paintUsers') {
	return (
		name: string | null | undefined,
		value: string | null | undefined,
		query: URLSearchParams
	) => {
		const fetcher = getServerProvider(provider(name))?.[kind];
		if (!fetcher) throw new RequestError(400, 'error.provider');
		return fetcher(identifier(value), pageNumber(query));
	};
}

export const badgeUsers = cosmeticUsers('badgeUsers');

export const paintUsers = cosmeticUsers('paintUsers');

export function channelUsage(query: URLSearchParams) {
	const page = pageNumber(query);
	if (page > USAGE_PAGES) throw new RequestError(400, 'status.400');
	return channelUsagePage(
		provider(query.get('platform')),
		identifier(query.get('id')),
		provider(query.get('provider')),
		page
	);
}

export function emoteChannels(
	name: string | null | undefined,
	value: string | null | undefined,
	query: URLSearchParams
) {
	const ref = resolveEmote(provider(name), identifier(value));
	const before = query.get('before');
	return fetchChannels(
		ref.provider,
		ref.id,
		pageNumber(query),
		before === null ? null : identifier(before)
	);
}
