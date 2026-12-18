import { ProviderError, requestJson } from '#lib/server/http.ts';
import { policies, cached } from '#lib/server/cache.ts';
import { config } from '#lib/server/config.ts';
import { log } from '#lib/server/logger.ts';

const ENDPOINT = 'https://gql.twitch.tv/gql';
/** Twitch website's Client-Id, works for public queries without a token */
const WEB_CLIENT_ID = 'kimne78kx3ncx6brgo4mv6wki5h1ko';

interface GqlError {
	message?: string;
}

const languageHeaders = (locale: string): Record<string, string> => ({
	'Accept-Language': locale.startsWith('en') ? locale : `${locale},en;q=0.9`
});

/**
 * Missing objects come back as `null`, so callers decide what is a 404. Transport and query errors
 * throw
 */
export async function twitchGql<T>(
	source: string,
	query: string,
	variables: Record<string, unknown> = {},
	locale?: string
): Promise<T> {
	const headers: Record<string, string> = {
		'Content-Type': 'application/json',
		'Client-Id': config.twitch.clientId || WEB_CLIENT_ID,
		...(locale && languageHeaders(locale))
	};
	if (config.twitch.oauth) headers.Authorization = `OAuth ${config.twitch.oauth}`;

	const result = await requestJson<{ data?: T | null; errors?: GqlError[] }>(source, ENDPOINT, {
		method: 'POST',
		headers,
		body: JSON.stringify({ query, variables })
	});

	if (!result?.data || typeof result.data !== 'object') {
		throw new ProviderError(source, result?.errors?.length ? 502 : 404);
	}
	return result.data;
}

export const userQuery = (byId: boolean) => `query User($user: ${byId ? 'ID!' : 'String!'}) {
	user(${byId ? 'id' : 'login'}: $user, lookupType: ALL) {
		id
		login
		displayName
		profileImageURL(width: 150)
	}
}`;

/**
 * For pages that only know a Twitch user's ID or login. Returns `undefined` on failure, which shows
 * the placeholder. Cached here because every provider's owners can be Twitch users
 */
export async function twitchAvatar(
	key: { id: string } | { login: string }
): Promise<string | undefined> {
	const byId = 'id' in key;
	const value = byId ? key.id : key.login.toLowerCase();
	if (!value || (byId ? !/^\d+$/.test(value) : !/^\w{1,25}$/.test(value))) return undefined;

	try {
		const avatar = await cached(
			`source:twitch:avatar:${byId ? 'id' : 'login'}:${value}`,
			policies.static,
			async () =>
				(
					await twitchGql<{ user: { profileImageURL?: string } | null }>(
						'[Twitch] Avatar',
						userQuery(byId),
						{ user: value }
					)
				).user?.profileImageURL ?? null
		);
		return avatar ?? undefined;
	} catch (err) {
		log.debug('Twitch', `Could not get the avatar of ${value}`, err);
		return undefined;
	}
}
