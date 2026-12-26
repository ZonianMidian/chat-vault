import type { ChannelProvider, ChannelData, Badges, Emotes, Set } from '#lib/types/common.ts';

/** Times used, by emote ID, or by `setId/version` for badges */
export type UsageCounts = Record<string, number>;

/** Part of the counts of a channel's chat, from the most used emote to the least */
export interface UsagePage {
	counts: UsageCounts;
	more: boolean;
}

/** Channels can have thousands of counted emotes, mostly long-removed ones */
export const USAGE_PAGES = 10;

/** Anything with a usage counter */
type Counted = Pick<Emotes, 'id' | 'provider' | 'uses'>;

/** Counts that missed a page's deadline and were streamed after it, by provider */
export type LateCounts = Record<string, UsageCounts>;

export function badgeUserDisplay(uses: number | null | undefined, canList: boolean) {
	if (uses == null) return null;
	if (!canList) return 'count';
	return uses > 0 ? 'tab' : null;
}

export const badgeKey = (badge: Pick<Badges, 'id' | 'version'>): string =>
	`${badge.id}/${badge.version}`;

/**
 * With `fill`, items missing from `counts` get 0: use it only when every item was counted,
 * as in a channel's own chat
 */
export function withUses<T extends Counted>(
	list: T[],
	counts: null | UsageCounts | undefined,
	keyOf: (item: T) => string = (item) => item.id,
	fill = false
): T[] {
	if (!counts) return list;

	let changed = false;
	const result = list.map((item) => {
		const uses = counts[keyOf(item)] ?? (fill ? 0 : undefined);
		if (uses === undefined || item.uses === uses) return item;

		changed = true;
		return { ...item, uses };
	});

	return changed ? result : list;
}

/** `counts` if any of `ids` was used, otherwise `null` */
export function countsFor(
	ids: string[],
	counts: null | UsageCounts | undefined
): null | UsageCounts {
	return counts && ids.some((id) => (counts[id] ?? 0) > 0) ? counts : null;
}

/**
 * Groups counted in one channel's chat: no counter at all unless one of their emotes was used. With
 * `complete` counts, the emotes missing from them were never used
 */
function withChatCounts<G extends { emotes: Emotes[] }>(
	groups: G[],
	counts: null | UsageCounts | undefined,
	complete: boolean
): G[] {
	const used = countsFor(
		groups.flatMap((group) => group.emotes.map((emote) => emote.id)),
		counts
	);
	if (!used) return groups;

	return groups.map((group) => ({
		...group,
		emotes: withUses(group.emotes, used, undefined, complete)
	}));
}

const CONTENT_GROUPS = [
	'follower',
	'sub',
	'subT2',
	'subT3',
	'bits',
	'special',
	'campaign'
] as const;

export const contentEmoteIds = ({ content }: ChannelData): string[] =>
	CONTENT_GROUPS.flatMap((key) => content[key]?.emotes.map((emote) => emote.id) ?? []);

/** A channel's own emotes, counted in its chat */
export function withContentCounts(
	channel: ChannelData,
	counts: null | UsageCounts | undefined,
	complete = true
): ChannelData {
	if (!counts) return channel;

	const keys = CONTENT_GROUPS.filter((key) => channel.content[key]);
	const groups = keys.map((key) => channel.content[key]!);
	const counted = withChatCounts(groups, counts, complete);
	if (counted === groups) return channel;

	const content = { ...channel.content };
	keys.forEach((key, i) => Object.assign(content, { [key]: counted[i] }));

	return { ...channel, content };
}

/** A provider's emotes on a channel, counted in its chat */
export function withProviderCounts(
	entry: ChannelProvider,
	counts: null | UsageCounts | undefined,
	complete = true
): ChannelProvider {
	const sets = withChatCounts(entry.sets, counts, complete);
	return sets === entry.sets ? entry : { ...entry, sets };
}

/**
 * Streamed counts for a list that may mix providers; each item reads its provider's counts. With
 * `ifUsed`, a provider whose items were all unused gets no counters, as in `countsFor`
 */
export function withLateUses<T extends Counted>(
	list: T[],
	late: LateCounts,
	keyOf: (item: T) => string = (item) => item.id,
	ifUsed = false
): T[] {
	const used = ifUsed
		? Object.fromEntries(
				Object.entries(late).filter(([provider, counts]) =>
					countsFor(list.filter((item) => item.provider === provider).map(keyOf), counts)
				)
			)
		: late;
	if (!Object.keys(used).length) return list;

	let changed = false;
	const result = list.map((item) => {
		const uses = used[item.provider]?.[keyOf(item)];
		if (uses === undefined || item.uses === uses) return item;

		changed = true;
		return { ...item, uses };
	});

	return changed ? result : list;
}

/** Counts of the channel that owns a set */
export const withSetCounts = (set: Set, late: LateCounts): Set => {
	const emotes = withLateUses(set.emotes, late);
	return emotes === set.emotes ? set : { ...set, emotes };
};
