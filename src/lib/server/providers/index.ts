import type { ProviderMeta } from '#lib/providers/types.ts';
import type { ServerProvider } from './types';

import { type Modules, folderOf, assert } from '#lib/providers/registry.ts';
import { providers as metadata } from '#lib/providers/index.ts';
import { withCache } from './cache';

export interface ServerEntry extends ServerProvider {
	id: string;
	meta: ProviderMeta;
}

const isFunction = (value: unknown): boolean => typeof value === 'function';

function check(meta: ProviderMeta, server: ServerProvider | undefined): ServerEntry {
	const { id } = meta;
	assert(server && typeof server === 'object', `${id}/index.server.ts has no default export`);
	assert(
		isFunction(server.emote) && isFunction(server.globalEmotes),
		`${id}: "emote" and "globalEmotes" are required`
	);

	const pairs: [string, unknown, string, unknown][] = [
		['emoteSearch', meta.emoteSearch, 'searchEmotes', server.searchEmotes],
		['emoteChannels', meta.emoteChannels, 'emoteChannels', server.emoteChannels],
		['channel', meta.channel, 'channel', server.channel],
		['channel.searchOrder', meta.channel?.searchOrder, 'searchChannels', server.searchChannels]
	];
	for (const [metaKey, metaValue, serverKey, serverValue] of pairs) {
		assert(
			(metaValue !== undefined) === isFunction(serverValue),
			`${id}: "${metaKey}" in index.ts and "${serverKey}" in index.server.ts go together`
		);
	}
	assert(!server.badgeUsers || server.badge, `${id}: "badgeUsers" needs "badge"`);
	assert(!server.paint === !server.globalPaints, `${id}: "paint" and "globalPaints" go together`);
	assert(!server.paintUsers || server.paint, `${id}: "paintUsers" needs "paint"`);
	assert(
		!server.liveChannels || server.searchChannels,
		`${id}: "liveChannels" needs "searchChannels"`
	);

	return { ...withCache(meta, server), id, meta };
}

/** Pairs each provider's metadata with its server module, checks they agree and caches it */
export function loadServerProviders(
	metas: readonly ProviderMeta[],
	modules: Modules<ServerProvider>
): ServerEntry[] {
	const servers = new Map(Object.entries(modules).map(([path, mod]) => [folderOf(path), mod]));

	for (const folder of servers.keys()) {
		assert(
			metas.some(({ id }) => id === folder),
			`${folder}/index.server.ts has no ${folder}/index.ts`
		);
	}

	const list = metas.map((meta) => check(meta, servers.get(meta.id)?.default));

	for (const { id, channelEmotes = {} } of list) {
		for (const platform of Object.keys(channelEmotes)) {
			assert(
				list.some((entry) => entry.id === platform && entry.channel),
				`${id}: "channelEmotes.${platform}" needs a provider with channels`
			);
		}
	}

	return list;
}

/** In `order`, like the metadata */
export const providers: readonly ServerEntry[] = loadServerProviders(
	metadata,
	import.meta.glob<{ default?: ServerProvider }>('/src/lib/providers/*/index.server.ts', {
		eager: true
	})
);

const byId = new Map(providers.map((entry) => [entry.id, entry]));

export const getServerProvider = (id: string): ServerEntry | null => byId.get(id) ?? null;

export const paintProviders: readonly string[] = providers
	.filter((entry) => entry.paint)
	.map(({ id }) => id);

/** What `/api/providers` lists under `supports` */
export const capabilities = (entry: ServerEntry) => ({
	badge: !!entry.badge,
	badgeUsers: !!entry.badgeUsers,
	globalBadges: !!entry.globalBadges,
	specialEmotes: !!entry.specialEmotes,
	paint: !!entry.paint,
	paintUsers: !!entry.paintUsers,
	globalPaints: !!entry.globalPaints,
	channel: !!entry.channel,
	emoteChannels: !!entry.emoteChannels,
	set: !!entry.set,
	searchEmotes: !!entry.searchEmotes,
	searchChannels: !!entry.searchChannels
});
