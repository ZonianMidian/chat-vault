import type { BTTVSetInfo, BTTVUser, BTTVSet } from './types';
import type { Set } from '#lib/types/common.ts';

import { transformEmotes, hasToken, options, API } from './shared.server';
import { twitchAvatar } from '#lib/server/sources/twitch/index.ts';
import { ProviderError, requestJson } from '#lib/server/http.ts';
import { policies, cached } from '#lib/server/cache.ts';
import { compareName } from '#lib/utils/index.ts';
import { log } from '#lib/server/logger.ts';

async function readUser(source: string, id: string): Promise<BTTVUser> {
	const user = await requestJson<BTTVUser>(
		source,
		`${API}/users/${encodeURIComponent(id)}`,
		options
	);
	if (!user) throw new ProviderError(source, 404);
	return user;
}

async function readSet(source: string, id: string): Promise<BTTVSet> {
	const set = await requestJson<BTTVSet>(
		source,
		`${API}/emote_sets/${encodeURIComponent(id)}`,
		options
	).catch((err) => {
		const hidden = err instanceof ProviderError && [401, 403].includes(err.status);
		throw hidden ? new ProviderError(source, 404) : err;
	});
	if (!set?.id || !set.user || !Array.isArray(set.sharedEmotes))
		throw new ProviderError(source, 502);
	return set;
}

async function describeSet(
	user: BTTVUser,
	{ id, name = null, emotes }: { id: string; name?: string | null; emotes: Set['emotes'] }
): Promise<Set> {
	const userName =
		user.name && user.displayName ? compareName(user.name, user.displayName) : 'BetterTTV';
	const source = `https://betterttv.com/users/${user.id}`;

	return {
		id,
		name,
		subtitle: null,
		tags: [],
		source,
		provider: 'bttv',
		owner: {
			id: user.providerId,
			username: userName,
			avatar: (user.providerId && (await twitchAvatar({ id: user.providerId }))) || '',
			source,
			platform: 'twitch'
		},
		emotes
	};
}

/** The default set of a user has the ID of the user */
export async function getBTTVSet(setId: string): Promise<Set> {
	const source = '[BetterTTV] Set';

	try {
		const user = await readUser(source, setId);
		return await describeSet(user, { id: user.id, emotes: transformEmotes(user) });
	} catch (err) {
		if (!hasToken || !(err instanceof ProviderError && err.status === 404)) throw err;
	}

	const set = await readSet(source, setId);
	return describeSet(await readUser(source, set.user), {
		id: set.id,
		name: set.name,
		emotes: transformEmotes(set)
	});
}

/** Users whose sets the token can read: its own account and the ones it edits */
const managedUsers = (): Promise<string[]> =>
	cached('source:bttv:managed', policies.static, async () => {
		const source = '[BetterTTV] Account';
		const [account, dashboards] = await Promise.all([
			requestJson<{ id: string }>(source, `${API}/account`, options),
			requestJson<{ id: string }[]>(source, `${API}/account/dashboards`, options)
		]);
		if (!account?.id || !Array.isArray(dashboards)) throw new ProviderError(source, 502);
		return [account.id, ...dashboards.map(({ id }) => id)];
	});

/** The default set of a channel, and the others when the token can read them */
export async function getBTTVUserSets(
	data: BTTVUser
): Promise<Pick<Set, 'mainSet' | 'emotes' | 'name' | 'id'>[]> {
	const source = '[BetterTTV] User sets';
	const { id } = data;
	const base = { id, name: null, mainSet: true, emotes: transformEmotes(data) };

	try {
		if (!hasToken || !(await managedUsers()).includes(id)) return [base];

		const others = await requestJson<BTTVSetInfo[]>(
			source,
			`${API}/users/${encodeURIComponent(id)}/emote_sets`,
			options
		);
		if (!Array.isArray(others)) throw new ProviderError(source, 502);
		if (!others.length) return [base];

		const [{ primaryEmoteSetId }, ...sets] = await Promise.all([
			readUser(source, id),
			...others.map((set) => readSet(source, set.id))
		]);
		const added = sets.map((set) => ({
			id: set.id,
			name: set.name ?? null,
			mainSet: set.id === primaryEmoteSetId,
			emotes: transformEmotes(set)
		}));
		return [{ ...base, mainSet: !added.some(({ mainSet }) => mainSet) }, ...added];
	} catch (err) {
		log.warn('BetterTTV', `Could not get the other sets of ${id}`, err);
		return [base];
	}
}
