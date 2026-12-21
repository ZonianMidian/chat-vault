import type { Channels, Channel } from '#lib/types/common.ts';
import type { TwitchUser } from './types';

import { ProviderError, RequestError } from '#lib/server/http.ts';
import { twitchGql } from '#lib/server/sources/twitch/index.ts';
import { userLookupQuery, usersQuery } from './queries.server';
import { CHANNELS_PER_PAGE } from '#lib/types/common.ts';
import { policies, cached } from '#lib/server/cache.ts';
import { compareName } from '#lib/utils/text.ts';
import { hash } from 'node:crypto';

type Lookup = 'ids' | 'logins';
type Profile = Pick<TwitchUser, 'id' | 'login' | 'displayName' | 'profileImageURL'>;
const BATCH_SIZE = 100;
/** Twitch GQL rejects queries with more than 15 root field aliases */
const LOOKUP_SIZE = 15;
/** Two pages per chunk: the next page is ready before it is asked for, with room for missing users */
const WINDOW = CHANNELS_PER_PAGE * 2;
/**
 * Upstream requests a page may add to what is cached. Pages build on the ones before them, so one
 * far past them would otherwise walk the whole list
 */
const MAX_FETCHES = 8;

/** The page that needs these users awaits the same cache entry, so a failure surfaces there */
const prefetch = (task: () => Promise<unknown>) => void task().catch(() => {});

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
	const chunks = Array.from({ length: Math.ceil(missing.length / LOOKUP_SIZE) }, (_, i) =>
		missing.slice(i * LOOKUP_SIZE, (i + 1) * LOOKUP_SIZE)
	);
	for (const users of await Promise.all(chunks.map((chunk) => lookupEach(key, chunk)))) {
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

function resolveWindow(key: Lookup, values: string[], onFetch?: () => void): Promise<Channel[]> {
	const id = hash('sha1', `${key}:${values.join(',')}`);
	return cached(`twitch:users:${id}`, policies.list, () => {
		onFetch?.();
		return getTwitchUsers(key, values);
	});
}

/** Part of an upstream list: `entries` counts what it returned, `values` keeps the usable ones */
interface UserChunk {
	total: number;
	entries: number;
	values: string[];
}

/**
 * Pages hold `CHANNELS_PER_PAGE` users: entries Twitch can't find are filled from the next chunk and
 * taken out of `total`. Once a page leaves the next one short, the chunk after it loads in the
 * background
 */
async function pagedUsers(
	key: Lookup,
	fetchChunk: (offset: number, limit: number, onFetch?: () => void) => Promise<UserChunk>,
	page: number
): Promise<Channels> {
	const end = page * CHANNELS_PER_PAGE;
	const resolved: Channel[] = [];
	const seen = new Set<string>();
	let total = Infinity;
	let skipped = 0;
	let offset = 0;
	let fetches = 0;
	const onFetch = () => void fetches++;

	while (resolved.length < end && offset < total && end - CHANNELS_PER_PAGE < total) {
		if (fetches >= MAX_FETCHES) throw new RequestError(400, 'error.page');

		const chunk = await fetchChunk(offset, WINDOW, onFetch);
		total = chunk.total;
		if (!chunk.entries) {
			total = offset;
			break;
		}

		const users = chunk.values.length ? await resolveWindow(key, chunk.values, onFetch) : [];
		const fresh = users.filter((user) => !seen.has(user.id) && seen.add(user.id));
		skipped += chunk.entries - fresh.length;
		resolved.push(...fresh);
		offset += WINDOW;
	}

	const next = offset;
	if (
		resolved.length > end - CHANNELS_PER_PAGE &&
		resolved.length < end + CHANNELS_PER_PAGE &&
		next < total
	) {
		prefetch(async () => {
			const { values } = await fetchChunk(next, WINDOW);
			if (values.length) await resolveWindow(key, values);
		});
	}

	return {
		total: offset >= total ? resolved.length : total - skipped,
		list: resolved.slice(end - CHANNELS_PER_PAGE, end)
	};
}

export const twitchUserPage = (key: Lookup, values: string[], page: number): Promise<Channels> =>
	pagedUsers(
		key,
		async (offset, limit) => {
			const slice = values.slice(offset, offset + limit);
			return { total: values.length, entries: slice.length, values: slice };
		},
		page
	);

/** Users of an upstream that pages Twitch IDs by `offset` and `limit` */
export const twitchIdPage = (
	fetchIds: (
		offset: number,
		limit: number,
		onFetch?: () => void
	) => Promise<{ total: number; entries: number; ids: string[] }>,
	page: number
): Promise<Channels> =>
	pagedUsers(
		'ids',
		async (offset, limit, onFetch) => {
			const { total, entries, ids } = await fetchIds(offset, limit, onFetch);
			return { total, entries, values: ids };
		},
		page
	);
