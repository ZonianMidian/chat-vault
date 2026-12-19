import type { JilTVEntry, JilTVImage, JilTVUser } from './types';
import type { Emotes, User } from '#lib/types/common.ts';

import { ProviderError, requestJson } from '#lib/server/http.ts';
import { compareName, toIsoDate } from '#lib/utils/index.ts';

const GQL = 'https://api.jiltv.app/v1/graphql';

interface GqlResponse<T> {
	data?: T;
	errors?: { extensions?: { code?: string } }[];
}

export async function gql<T>(
	source: string,
	query: string,
	variables: Record<string, unknown> = {}
): Promise<T> {
	const result = await requestJson<GqlResponse<T>>(source, GQL, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ query, variables })
	}).catch((err: unknown) => {
		if (err instanceof ProviderError && err.status === 429)
			throw new ProviderError(source, 503);
		throw err;
	});
	if (result?.errors && !Array.isArray(result.errors)) throw new ProviderError(source, 502);
	if (result?.errors?.length) {
		const codes = result.errors.map((error) => error?.extensions?.code);
		if (codes.includes('rate_limited')) throw new ProviderError(source, 503);
		const missing = codes.every((code) => code === 'not_found' || code === 'invalid_id');
		throw new ProviderError(source, missing ? 404 : 502);
	}
	if (!result?.data || typeof result.data !== 'object' || Array.isArray(result.data))
		throw new ProviderError(source, 502);
	return result.data;
}

export const userFields = `
	id username displayName avatarUrl
	connections { platform platformId login displayName avatarUrl primary }`;

export const imageFields = 'id name host nsfw animated zeroWidth';

export const entryFields = `
	${imageFields}
	emote { owner { username displayName } createdAt listed }`;

export const SUPPORTED_PLATFORMS = ['TWITCH', 'KICK', 'YOUTUBE'] as const;

export function connectionName(connection: JilTVUser['connections'][number]): string {
	const { login, displayName } = connection;
	return compareName(login, displayName) || displayName || login;
}

export function transformUser(source: string, user: JilTVUser): User {
	if (!user?.id || !user.username || !Array.isArray(user.connections))
		throw new ProviderError(source, 502);
	const linked =
		user.connections.find(
			(connection) =>
				connection.primary &&
				(SUPPORTED_PLATFORMS as readonly string[]).includes(connection.platform)
		) ??
		SUPPORTED_PLATFORMS.map((platform) =>
			user.connections.find((connection) => connection.platform === platform)
		).find(Boolean);
	return {
		id: linked?.platformId ?? user.id,
		username:
			(linked && connectionName(linked)) ||
			compareName(user.username, user.displayName) ||
			user.username,
		platform: linked?.platform.toLowerCase() ?? 'jiltv',
		source: `https://jiltv.app/users/${user.id}`,
		avatar: linked?.avatarUrl || user.avatarUrl || undefined
	};
}

export function emoteImage(source: string, item: JilTVImage, scale = 4): string {
	if (
		!item?.id ||
		!item.name ||
		!/^https:\/\/cdn\.jiltv\.app\/emotes\/[\w-]+\/\d+$/.test(item.host) ||
		typeof item.nsfw !== 'boolean' ||
		typeof item.animated !== 'boolean' ||
		typeof item.zeroWidth !== 'boolean'
	)
		throw new ProviderError(source, 502);
	return `${item.host}/${scale}x.webp`;
}

export function transformEntries(source: string, items: JilTVEntry[]): Emotes[] {
	if (!Array.isArray(items)) throw new ProviderError(source, 502);
	return items.map((item) => {
		const image = emoteImage(source, item);
		if (!item.emote?.owner?.username || typeof item.emote.listed !== 'boolean')
			throw new ProviderError(source, 502);
		const { owner, createdAt, listed, channelCount } = item.emote;
		return {
			id: item.id,
			name: item.name,
			image,
			provider: 'jiltv',
			owner: compareName(owner.username, owner.displayName) || owner.username,
			zero_width: item.zeroWidth,
			animated: item.animated,
			approved: listed && !item.nsfw,
			createdAt: toIsoDate(createdAt),
			...(channelCount != null && { channelCount })
		};
	});
}
