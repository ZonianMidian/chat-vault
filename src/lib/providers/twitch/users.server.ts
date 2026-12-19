import type { Channels, Channel } from '#lib/types/common.ts';
import type { TwitchUser } from './types';

import { twitchGql } from '#lib/server/sources/twitch/index.ts';
import { userLookupQuery, usersQuery } from './queries.server';
import { CHANNELS_PER_PAGE } from '#lib/types/common.ts';
import { policies, cached } from '#lib/server/cache.ts';
import { ProviderError } from '#lib/server/http.ts';
import { compareName } from '#lib/utils/text.ts';
import { hash } from 'node:crypto';

type Lookup = 'ids' | 'logins';
type Profile = Pick<TwitchUser, 'id' | 'login' | 'displayName' | 'profileImageURL'>;
const BATCH_SIZE = 100;
/** Twitch GQL rejects queries with more than 15 root field aliases */
const LOOKUP_SIZE = 15;
/** Twice a page, so the users Twitch can't resolve don't leave a page short */
const WINDOW = CHANNELS_PER_PAGE * 2;

const source = '[Twitch] Users';

function toChannel(user: Profile | null | undefined): Channel | null {
	if (!user?.id || !user.login) return null;
	return {
		id: user.id,
		username: compareName(user.login, user.displayName) || user.login,
		avatar: user.profileImageURL ?? '',
		platform: 'twitch'
	};
}

const lookupKey = (key: Lookup, user: Profile) =>
	key === 'ids' ? user.id : user.login.toLowerCase();

async function lookupEach(key: Lookup, values: string[]): Promise<Profile[]> {
	const variables = Object.fromEntries(values.map((value, i) => [`v${i}`, value]));
	const data = await twitchGql<Record<string, Profile | null>>(
		source,
		userLookupQuery(key, values.length),
		variables
	);
	return values
		.map((_, i) => data?.[`u${i}`])
		.filter((user): user is Profile => !!user?.id && !!user.login);
}

export async function getTwitchUsers(key: Lookup, values: string[]): Promise<Channel[]> {
	const found = new Map<string, Profile>();
	for (let i = 0; i < values.length; i += BATCH_SIZE) {
		const batch = values.slice(i, i + BATCH_SIZE);
		const { users } = await twitchGql<{ users: (Profile | null)[] }>(source, usersQuery(key), {
			values: batch
		});
		if (!Array.isArray(users)) throw new ProviderError(source, 502);

		for (const user of users) {
			if (user?.id && user.login) found.set(lookupKey(key, user), user);
		}
	}

	const missing = values.filter((value) => !found.has(value.toLowerCase()));
	for (let i = 0; i < missing.length; i += LOOKUP_SIZE) {
		const users = await lookupEach(key, missing.slice(i, i + LOOKUP_SIZE));
		for (const user of users) found.set(lookupKey(key, user), user);
	}

	const seen = new Set<string>();
	return values.flatMap((value) => {
		const user = toChannel(found.get(value.toLowerCase()));
		if (!user || seen.has(user.id)) return [];
		seen.add(user.id);
		return [user];
	});
}

function resolveWindow(key: Lookup, values: string[]): Promise<Channel[]> {
	const id = hash('sha1', `${key}:${values.join(',')}`);
	return cached(`twitch:users:${id}`, policies.list, () => getTwitchUsers(key, values));
}

/** Pages hold `CHANNELS_PER_PAGE` resolved users; accounts Twitch can't find are skipped without gaps */
export async function twitchUserPage(
	key: Lookup,
	values: string[],
	page: number
): Promise<Channels> {
	const end = page * CHANNELS_PER_PAGE;
	const resolved: Channel[] = [];
	let offset = 0;
	while (resolved.length < end && offset < values.length) {
		resolved.push(...(await resolveWindow(key, values.slice(offset, offset + WINDOW))));
		offset += WINDOW;
	}

	const consumed = Math.min(offset, values.length);
	return {
		total: values.length - (consumed - resolved.length),
		list: resolved.slice(end - CHANNELS_PER_PAGE, end)
	};
}
