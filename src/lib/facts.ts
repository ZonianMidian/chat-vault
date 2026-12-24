import type { ChannelData, Extras, Badge, Emote, Paint, User, Set } from '#lib/types/common.ts';

import { providerName } from '#lib/providers/index.ts';
import { getChannelPath } from '#lib/utils/text.ts';

/** Link previews are read in any language, so an emoji says what each fact is about */
export const factEmoji = {
	global: '🌍',
	animated: '🎞️',
	still: '🖼️',
	zero_width: '🎭',
	unapproved: '🚫',
	private: '🔒',
	owner: '👤',
	artist: '🎨',
	created: '📅',
	removed: '🗑️',
	live: '🔴',
	users: '👥',
	emotes: '🖼️',
	tier: '⭐',
	bits: '💎',
	follower: '💜',
	gift: '🎁',
	points: '🪙',
	event: '🎉',
	limited: '⏳',
	hype: '🚂',
	prime: '👑',
	turbo: '⚡',
	security: '🔐',
	watchtime: '⌚'
};

export type FactKind = keyof typeof factEmoji;

export interface Fact {
	kind: FactKind;
	text?: string;
	date?: Date;
	path?: string;
}

const typeFacts: Record<string, FactKind> = {
	BITS_BADGE_TIERS: 'bits',
	CHANNEL_POINTS: 'points',
	MEGA_COMMERCE: 'hype',
	SPECIAL_EVENT: 'event',
	SUBSCRIPTIONS: 'tier',
	LIMITED_TIME: 'limited',
	SUB_OR_GIFT: 'gift',
	HYPE_TRAIN: 'hype',
	TWO_FACTOR: 'security',
	WATCHTIME: 'watchtime',
	FOLLOWER: 'follower',
	MEMBERS: 'tier',
	PRIME: 'prime',
	TURBO: 'turbo'
};

type Row = (Fact | null | false | undefined)[];

const rowsOf = (...rows: Row[]): Fact[][] =>
	rows.map((row) => row.filter((fact) => !!fact)).filter((row) => row.length > 0);

/** Groups of three digits split by a space, which no language reads as a decimal mark */
export const formatCount = (count: number): string =>
	String(count).replace(/\B(?=(\d{3})+$)/g, '\u00a0');

export const isoDate = (date: Date): string => date.toISOString().slice(0, 10);

const countFact = (kind: FactKind, count: number | null | undefined): Fact | null =>
	count ? { kind, text: formatCount(count) } : null;

function dateFact(kind: FactKind, value: Date | string | null | undefined): Fact | null {
	const date = value ? new Date(value) : null;
	return date && !isNaN(date.valueOf()) ? { kind, date } : null;
}

/** For the `motion` of the locale strings */
export const motionOf = ({ animated }: { animated?: boolean }): string =>
	animated === undefined ? 'unknown' : animated ? 'animated' : 'static';

const motionFact = (animated: boolean | undefined): Fact | null =>
	animated === undefined ? null : { kind: animated ? 'animated' : 'still' };

const userFacts = (kind: FactKind, users: (User | null | undefined)[] = []): Fact[] =>
	users.flatMap((user) =>
		user?.username ? [{ kind, text: user.username, path: getChannelPath(user) }] : []
	);

/** Who made an item. The accounts that providers use for global items say nothing */
export function ownerOf(item: {
	provider: string;
	owner: User | null;
	global: boolean;
}): User | null {
	const provider = providerName(item.provider).toLowerCase();
	const name = item.owner?.username?.toLowerCase();
	if (!name || name === provider || (item.global && name.startsWith(provider))) return null;
	return item.owner;
}

/** How people get an item */
export function accessFact(item: {
	type?: string | null;
	tier?: number | null;
	cost?: number | null;
}): Fact | null {
	if (item.cost) return countFact('bits', item.cost);
	if (item.tier) return { kind: 'tier', text: String(item.tier) };

	const kind = item.type ? typeFacts[item.type] : undefined;
	return kind ? { kind } : null;
}

/** An emote with what other sources know about it */
export function withExtras(emote: Emote, extras: Extras | null): Emote {
	if (!extras) return emote;
	const type = emote.type ?? extras.type ?? null;

	return {
		...emote,
		type,
		artist: emote.artist ?? extras.artist ?? null,
		tier: emote.tier || (type === 'SUBSCRIPTIONS' ? extras.tier : emote.tier),
		cost: emote.cost || (type === 'BITS_BADGE_TIERS' ? extras.cost : emote.cost)
	};
}

export const emoteFacts = (source: Emote, extras: Extras | null = null): Fact[][] => {
	const emote = withExtras(source, extras);
	const removed = dateFact('removed', emote.deletedAt ?? extras?.deletedAt);

	return rowsOf(
		[
			emote.global && { kind: 'global' },
			motionFact(emote.animated),
			// No emoji says it on its own
			emote.zero_width && { kind: 'zero_width', text: 'Zero-Width' },
			emote.approved === false && { kind: 'unapproved' },
			emote.deleted && !removed && { kind: 'removed' },
			...userFacts('owner', [ownerOf(emote)]),
			...userFacts('artist', [emote.artist])
		],
		[
			dateFact('created', emote.createdAt ?? extras?.createdAt),
			removed,
			accessFact(emote),
			countFact('users', emote.channels.total)
		]
	);
};

export const badgeFacts = (badge: Badge, extras: Extras | null = null): Fact[][] =>
	rowsOf(
		[
			badge.global && { kind: 'global' },
			motionFact(badge.animated),
			...userFacts('owner', [ownerOf(badge)]),
			...userFacts('artist', badge.artists)
		],
		[
			dateFact('created', badge.createdAt ?? extras?.createdAt),
			dateFact('removed', extras?.deletedAt),
			accessFact(badge),
			countFact('users', badge.uses)
		]
	);

export const paintFacts = (paint: Paint): Fact[][] =>
	rowsOf(
		[
			{ kind: 'global' },
			motionFact(paint.animated),
			...userFacts('owner', [ownerOf(paint)]),
			...userFacts('artist', paint.artists)
		],
		[dateFact('created', paint.createdAt), countFact('users', paint.uses)]
	);

export const channelFacts = ({ user }: ChannelData): Fact[][] =>
	rowsOf([
		countFact('users', user.followers),
		dateFact('created', user.createdAt),
		user.stream && {
			kind: 'live',
			text: [formatCount(user.stream.viewers), user.stream.category?.name]
				.filter(Boolean)
				.join(' · ')
		}
	]);

export const setFacts = (set: Set): Fact[][] =>
	rowsOf([
		set.global && { kind: 'global' },
		...userFacts('owner', [ownerOf({ ...set, global: !!set.global })]),
		countFact('emotes', set.emotes.length)
	]);

/** The description of an item, unless it only repeats the name */
export function describe(item: { name: string; description?: string | null }): string | null {
	const text = item.description?.replace(/\s+/g, ' ').trim();
	return text && text.toLowerCase() !== item.name.trim().toLowerCase() ? text : null;
}

const plain = ({ kind, text, date }: Fact): string =>
	[factEmoji[kind], date ? isoDate(date) : text].filter(Boolean).join(' ');

/** One line per row */
export function writeFacts(
	rows: Fact[][],
	{
		write = plain,
		after = []
	}: { write?: (fact: Fact) => string; after?: (string | null)[] } = {}
): string {
	const lines = rows.map((row) => row.map(write).join(' · '));
	return [...lines, ...after].filter(Boolean).join('\n');
}
