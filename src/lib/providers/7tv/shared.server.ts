import type { STVConnection, STVSetEmote, STVUser } from './types';
import type { Emotes, User } from '#lib/types/common.ts';

import { ProviderError, requestJson } from '#lib/server/http.ts';
import { compareName } from '#lib/utils/index.ts';
import { ulidDate } from '#lib/utils/ids.ts';

export const GQL = 'https://7tv.io/v4/gql';
export const GQL_V3 = 'https://7tv.io/v3/gql';

export const NIL_ID = '00000000000000000000000000';

export const CHANNELS_PER_PAGE = 18;
export const SET_PAGE = 1000;

export const emoteImage = (emoteId: string, scale = 4): string =>
	`https://cdn.7tv.app/emote/${emoteId}/${scale}x.webp`;

export const setName = (name: string): string | null => (name.endsWith(`'s Emotes`) ? null : name);

const connectionFields = `
	platform
	platformId
	platformUsername
	platformDisplayName
	platformAvatarUrl`;

export const userFields = `
	id
	mainConnection {${connectionFields}
	}
	connections {${connectionFields}
	}`;

export const setEmoteFields = `
	id
	alias
	flags {
		zeroWidth
	}
	emote {
		id
		defaultName
		flags {
			publicListed
			private
			animated
			defaultZeroWidth
		}
		owner {
			id
			mainConnection {
				platform
				platformUsername
				platformDisplayName
			}
		}
	}`;

interface GqlError {
	message?: string;
	extensions?: { code?: string; status?: number };
}

/**
 * Search and emote channels share a budget of ~100 requests/min per IP, going over locks them
 * for ~1 hour. 7TV reports it as HTTP 200 with a RATE_LIMIT_EXCEEDED error
 */
const isRateLimit = (error: GqlError): boolean =>
	error?.extensions?.code === 'RATE_LIMIT_EXCEEDED' || error?.extensions?.status === 429;

export async function gql<T>(
	source: string,
	operationName: string,
	query: string,
	variables: Record<string, unknown>,
	endpoint = GQL
): Promise<T> {
	const result = await requestJson<{ data?: T; errors?: GqlError[] }>(source, endpoint, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ operationName, query, variables })
	});

	if (Array.isArray(result?.errors) && result.errors.length) {
		throw new ProviderError(source, result.errors.some(isRateLimit) ? 503 : 404);
	}
	if (!result?.data || typeof result.data !== 'object' || Array.isArray(result.data))
		throw new ProviderError(source, 502);
	return result.data;
}

const platforms: Partial<Record<STVConnection['platform'], User['platform']>> = {
	TWITCH: 'twitch',
	KICK: 'kick'
};

/** Prefers the linked Twitch, then Kick account, else the 7TV profile */
export function transformUser(user: STVUser | null | undefined): User | null {
	if (!user || user.id === NIL_ID) return null;

	const connections = [user.mainConnection, ...(user.connections ?? [])].filter(
		(conn): conn is STVConnection => !!conn
	);
	const linked =
		connections.find((conn) => conn.platform === 'TWITCH') ??
		connections.find((conn) => conn.platform === 'KICK');
	const shown = linked ?? user.mainConnection;
	const avatar = shown?.platformAvatarUrl ?? undefined;

	if (linked) {
		return {
			id: linked.platformId,
			avatar,
			username: compareName(linked.platformUsername, linked.platformDisplayName),
			platform: platforms[linked.platform]!,
			source: `https://7tv.app/users/${user.id}`
		};
	}

	return {
		id: user.id,
		avatar,
		username: shown ? compareName(shown.platformUsername, shown.platformDisplayName) : null,
		platform: '7tv' as User['platform'],
		source: `https://7tv.app/users/${user.id}`
	};
}

export const ownerName = (user: STVUser | null | undefined): string | null => {
	const conn = user && user.id !== NIL_ID ? user.mainConnection : null;
	return conn ? compareName(conn.platformUsername, conn.platformDisplayName) : null;
};

/** Uses the alias the set gives each emote */
export function transformSetEmotes(items: STVSetEmote[] | null | undefined): Emotes[] {
	if (items != null && (!Array.isArray(items) || items.some((item) => !item?.id)))
		throw new ProviderError('[7TV] Set', 502);

	return (items ?? []).map((item) => {
		const flags = item.emote?.flags;

		return {
			id: item.id,
			name: item.alias || item.emote?.defaultName || '',
			image: emoteImage(item.id),
			owner: ownerName(item.emote?.owner),
			zero_width: item.flags?.zeroWidth ?? flags?.defaultZeroWidth ?? false,
			...(typeof flags?.animated === 'boolean' && { animated: flags.animated }),
			...(typeof flags?.publicListed === 'boolean' && { approved: flags.publicListed }),
			createdAt: ulidDate(item.id),
			provider: '7tv'
		};
	});
}
