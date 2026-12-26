import type { CachedCapability, ServerProvider, ExtraInfo } from './types';
import type { EmoteSearchOptions } from '#lib/emotes/search.ts';
import type { ProviderMeta } from '#lib/providers/types.ts';
import type { PageRequest } from '../emotes/pages';

import {
	type RevalidateOptions,
	type Revalidation,
	type CachePolicy,
	revalidate,
	policies,
	cached
} from '../cache';

/** Default policy of each capability, a provider overrides the TTL with `cache` */
export const capabilityPolicies: Record<CachedCapability, CachePolicy> = {
	emote: policies.entity,
	globalEmotes: policies.globals,
	specialEmotes: policies.specials,
	set: policies.entity,
	searchEmotes: policies.list,
	emoteChannels: policies.list,
	channelEmotes: policies.live,
	variants: policies.static,
	badge: policies.entity,
	badgeUsers: policies.list,
	globalBadges: policies.globals,
	paint: policies.entity,
	paintUsers: policies.list,
	globalPaints: policies.globals,
	channel: policies.live,
	resolveChannel: policies.static,
	searchChannels: policies.live,
	liveChannels: policies.live,
	'extras.emote': policies.extras,
	'extras.badge': policies.extras,
	'dates.globalEmotes': policies.dates,
	'dates.globalBadges': policies.dates,
	'usage.channel': policies.usage,
	'usage.globalBadges': policies.usage,
	'usage.globalPaints': policies.usage
};

type Capability = (...args: never[]) => Promise<unknown>;

type Revalidator<F extends Capability> = (
	options: RevalidateOptions,
	...args: Parameters<F>
) => Promise<Revalidation>;

const revalidators = new WeakMap<Capability, Revalidator<Capability>>();

/** Refetches the cache entry a wrapped capability reads, for background refreshes */
export const revalidator = <F extends Capability>(fn: F | undefined): null | Revalidator<F> =>
	(fn && (revalidators.get(fn) as Revalidator<F> | undefined)) ?? null;

function searchKey(options: EmoteSearchOptions, page: PageRequest): string {
	const query = options.exact ? options.query : options.query.toLowerCase();
	const flags = [options.zeroWidth, options.personal, options.exact].map(Number).join('');

	return `${options.format}:${flags}:${options.sort}:${page.count}@${page.cursor ?? ''}:${query}`;
}

function applicable<T>(
	lookup: ((item: T, id: string) => Promise<ExtraInfo | null>) | undefined,
	supports?: (item: T) => boolean
) {
	if (!lookup || !supports) return lookup;
	return (item: T, id: string) => (supports(item) ? lookup(item, id) : Promise.resolve(null));
}

/** Wraps every capability of `server` in the shared cache, keyed by provider, capability and arguments */
export function withCache(meta: ProviderMeta, server: ServerProvider): ServerProvider {
	const wrap = <F extends Capability>(
		name: CachedCapability,
		fn: F | undefined,
		keyOf: (...args: Parameters<F>) => string,
		policyOf?: (...args: Parameters<F>) => CachePolicy
	): F | undefined => {
		const ttl = server.cache?.[name];
		if (!fn || ttl === false) return fn;

		const entry = (...args: Parameters<F>) => {
			const policy = policyOf?.(...args) ?? capabilityPolicies[name];
			return {
				key: `provider:${meta.id}:${name}:${keyOf(...args)}`,
				policy: ttl === undefined ? policy : { ...policy, ttl },
				fetcher: () => fn(...args)
			};
		};

		const wrapped = ((...args: Parameters<F>) => {
			const { key, policy, fetcher } = entry(...args);
			return cached(key, policy, fetcher);
		}) as F;

		const refresh: Revalidator<F> = (options, ...args) => {
			const { key, policy, fetcher } = entry(...args);
			return revalidate(key, policy, fetcher, options);
		};
		revalidators.set(wrapped, refresh as Revalidator<Capability>);

		return wrapped;
	};

	const { channelEmotes, liveChannels, extras, dates, usage } = server;

	return {
		...server,
		emote: wrap('emote', server.emote, (id) => id)!,
		globalEmotes: wrap('globalEmotes', server.globalEmotes, () => 'all')!,
		specialEmotes: wrap('specialEmotes', server.specialEmotes, () => 'all'),
		set: wrap('set', server.set, (id) => id),
		searchEmotes: wrap('searchEmotes', server.searchEmotes, searchKey, (options) =>
			options.query ? policies.list : policies.trending
		),
		emoteChannels: wrap(
			'emoteChannels',
			server.emoteChannels,
			(id, page, before) =>
				`${id}:${meta.emoteChannels?.paging === 'cursor' ? (before ?? '') : page}`
		),
		channelEmotes:
			channelEmotes &&
			Object.fromEntries(
				Object.entries(channelEmotes).map(([platform, fn]) => [
					platform,
					wrap('channelEmotes', fn, (channelId) => `${platform}:${channelId}`)!
				])
			),
		variants: wrap('variants', server.variants, (emote) => `${emote.id}:${emote.name}`),

		badge: wrap('badge', server.badge, (id, { i18n }) => `${id}:${i18n.locale}`),
		badgeUsers: wrap('badgeUsers', server.badgeUsers, (id, page) => `${id}:${page}`),
		globalBadges: wrap('globalBadges', server.globalBadges, (i18n) => i18n.locale),

		paint: wrap('paint', server.paint, (id) => id),
		paintUsers: wrap('paintUsers', server.paintUsers, (id, page) => `${id}:${page}`),
		globalPaints: wrap('globalPaints', server.globalPaints, () => 'all'),

		channel: wrap('channel', server.channel, (login, i18n) => `${login}:${i18n.locale}`),
		resolveChannel: wrap('resolveChannel', server.resolveChannel, (login) =>
			login.toLowerCase()
		),
		searchChannels: wrap('searchChannels', server.searchChannels, (query) =>
			query.toLowerCase()
		),
		liveChannels: liveChannels && {
			...liveChannels,
			page: wrap(
				'liveChannels',
				liveChannels.page,
				(cursor, count) => `${count}:${JSON.stringify(cursor)}`
			)!
		},

		extras: extras && {
			...extras,
			emote: applicable(
				wrap('extras.emote', extras.emote, (_emote, baseId) => baseId),
				extras.supportsEmote
			),
			badge: applicable(
				wrap('extras.badge', extras.badge, (badge) => `${badge.id}:${badge.version}`),
				extras.supportsBadge
			)
		},
		dates: dates && {
			...dates,
			globalEmotes: wrap('dates.globalEmotes', dates.globalEmotes, () => 'all'),
			globalBadges: wrap('dates.globalBadges', dates.globalBadges, () => 'all')
		},
		usage: usage && {
			...usage,
			channel: wrap(
				'usage.channel',
				usage.channel,
				(channelId, page) => `${channelId}:${page}`
			),
			globalBadges: wrap('usage.globalBadges', usage.globalBadges, () => 'all'),
			globalPaints: wrap('usage.globalPaints', usage.globalPaints, () => 'all')
		}
	};
}
