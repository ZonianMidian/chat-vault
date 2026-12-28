import type { GlobalRecord, RecordKind } from '../providers/types';
import type { Badges, Emotes } from '#lib/types/common.ts';
import type { ServerEntry } from '../providers';

import { type CachePolicy, revalidate, policies, peek } from '../cache';
import { commitMessage, publishJson } from '../git';
import { defaultLocale } from '#lib/i18n/index.ts';
import { getServerProvider } from '../providers';
import { createTranslator } from '../i18n';
import { imageAnimated } from './files';
import { inDateOrder } from './order';
import { config } from '../config';
import { log } from '../logger';

export type GlobalRecords = Record<string, GlobalRecord>;

export interface RecordedItem {
	id: string;
	name: string;
	/** Only when it can't be worked out from the ID */
	image?: string;
}

interface Pending {
	/** First check that saw the change */
	since: string;
	/** The new name and image, `null` when the item is missing */
	state: string | null;
}

export interface TrackedRecords {
	/** Records newer than the bundled ones */
	changes: GlobalRecords;
	pending: Record<string, Pending>;
}

const kinds = {
	emotes: {
		name: 'emoteName',
		noun: 'emote',
		label: 'global emote',
		scope: 'Emote',
		file: 'global-emote-dates'
	},
	badges: {
		name: 'badgeName',
		noun: 'badge',
		label: 'badge',
		scope: 'Badge',
		file: 'global-badge-dates'
	},
	specials: {
		name: 'emoteName',
		noun: 'emote',
		label: 'special emote',
		scope: 'Emote',
		file: 'special-emote-dates'
	}
} as const;

const policy: CachePolicy = { ...policies.files, allowEmpty: true };

/** ms a removal or an edit has to last before it is recorded: one bad answer is not a change */
const CONFIRMATION = 2 * 60 * 60 * 1000;
/** A list missing more than this share of its items is a broken answer */
const MAX_MISSING = 1 / 4;

const cacheKey = (kind: RecordKind, provider: string): string =>
	`source:${kind}:tracked:${provider}`;

const bundledRecords = (kind: RecordKind, provider: string): GlobalRecords | null =>
	(getServerProvider(provider)?.dates?.local?.[kind] as GlobalRecords | undefined) ?? null;

/** Key of a badge in the bundled data, versions other than the first one are part of it */
export const badgeRecordId = ({ id, version }: Pick<Badges, 'id' | 'version'>): string =>
	version && version !== '1' ? `${id}~${version}` : id;

export const isRemoved = ({ removedAt, removed }: GlobalRecord): boolean =>
	!!removedAt || !!removed;

const sameState = (kind: RecordKind, a: GlobalRecord | undefined, b: GlobalRecord): boolean =>
	!!a &&
	a[kinds[kind].name] === b[kinds[kind].name] &&
	a.image === b.image &&
	isRemoved(a) === isRemoved(b);

/** Every global or special item a provider has had, `null` when that kind is not recorded */
export async function globalRecords(
	kind: RecordKind,
	provider: string
): Promise<GlobalRecords | null> {
	const bundled = bundledRecords(kind, provider);
	if (!bundled) return null;

	const tracked = await peek<TrackedRecords>(cacheKey(kind, provider));
	return { ...bundled, ...tracked?.changes };
}

/** In the order of the records, where the items not recorded yet get the place they will have */
export async function inRecordOrder<Item extends { createdAt?: string | null }>(
	kind: RecordKind,
	provider: string,
	items: Item[],
	recordId: (item: Item) => string
): Promise<Item[]> {
	const records = await globalRecords(kind, provider);
	if (!records) return items;

	const now = new Date().toISOString();
	const unrecorded = items.flatMap((item) => {
		const id = recordId(item);
		return id in records ? [] : [[id, { addedAt: item.createdAt ?? now }] as const];
	});
	const all = { ...records, ...Object.fromEntries(unrecorded) };

	const order = new Map(inDateOrder(all).map(([id], index) => [id, index]));
	const position = (item: Item) => order.get(recordId(item))!;
	return items.toSorted((a, b) => position(a) - position(b));
}

async function removedRecords(kind: RecordKind, provider: string, live: Set<string>) {
	const records = await globalRecords(kind, provider);
	return Object.entries(records ?? {}).filter(
		([id, record]) => isRemoved(record) && !live.has(id)
	);
}

type EmoteKind = Exclude<RecordKind, 'badges'>;

function recordedEmotes(provider: string, records: [string, GlobalRecord][]): Emotes[] {
	const meta = getServerProvider(provider)?.meta;
	const still = meta?.detectMotion?.includes('emote') ? undefined : false;

	return records.flatMap(([id, record]) => {
		const image = record.image === undefined ? meta?.emoteImage?.(id) : record.image;
		if (!image || meta?.emoteIdScore?.(id) === 0) return [];

		return {
			id,
			name: record.emoteName ?? id,
			image,
			owner: null,
			provider,
			animated: record.animated ?? still,
			createdAt: record.addedAt,
			...(record.type && { type: record.type }),
			...(record.setId && { setId: record.setId }),
			...(isRemoved(record) && { deleted: true, deletedAt: record.removedAt })
		};
	});
}

/** Fills `animated` from the records, so the files of known emotes are not read */
export async function withRecordedMotion(provider: string, emotes: Emotes[]): Promise<Emotes[]> {
	const records = await globalRecords('emotes', provider);
	if (!records) return emotes;
	return emotes.map((emote) => ({
		...emote,
		animated: emote.animated ?? records[emote.id]?.animated
	}));
}

/** The recorded emotes that are no longer in `live` */
export const removedEmotes = async (
	provider: string,
	live: Emotes[],
	kind: EmoteKind = 'emotes'
): Promise<Emotes[]> =>
	recordedEmotes(
		provider,
		await removedRecords(kind, provider, new Set(live.map(({ id }) => id)))
	);

/** The recorded emotes that are still available */
export async function availableEmotes(provider: string, kind: EmoteKind): Promise<Emotes[]> {
	const records = Object.entries((await globalRecords(kind, provider)) ?? {});
	return recordedEmotes(
		provider,
		records.filter(([, record]) => !isRemoved(record))
	);
}

/**
 * The record of a global or special emote. One can leave a list for the other with the same ID, so
 * the list where it is still available wins, then the one it left last
 */
export async function emoteRecord(provider: string, id: string): Promise<GlobalRecord | null> {
	const lists = await Promise.all([
		globalRecords('emotes', provider),
		globalRecords('specials', provider)
	]);
	const records = lists.flatMap((list) => list?.[id] ?? []);

	return (
		records.find((record) => !isRemoved(record)) ??
		records.sort((a, b) => (b.removedAt ?? '').localeCompare(a.removedAt ?? ''))[0] ??
		null
	);
}

/** The recorded badges that are no longer in `live` */
export async function removedBadges(provider: string, live: Badges[]): Promise<Badges[]> {
	const present = new Set(
		live.flatMap((badge) => (badge.provider === provider ? badgeRecordId(badge) : []))
	);

	return (await removedRecords('badges', provider, present)).flatMap(([key, record]) => {
		if (!record.image) return [];
		const [id, version = '1'] = key.split('~');

		return {
			id,
			title: record.badgeName ?? id,
			version,
			description: null,
			image: record.image,
			type: 'GLOBALS',
			provider,
			animated: !!record.animated,
			deleted: true,
			createdAt: record.addedAt,
			deletedAt: record.removedAt
		};
	});
}

/** What changed between the records and the current list, additions and returns count at once */
export function compareRecords(
	kind: RecordKind,
	live: RecordedItem[],
	records: GlobalRecords,
	pending: TrackedRecords['pending'],
	now: Date,
	partial = false
): TrackedRecords {
	const field = kinds[kind].name;
	const date = now.toISOString();
	const present = new Set(live.map(({ id }) => id));
	const result: TrackedRecords = { changes: {}, pending: {} };

	const active = Object.keys(records).filter((id) => !isRemoved(records[id]));
	const missing = partial ? [] : active.filter((id) => !present.has(id));
	if (missing.length > active.length * MAX_MISSING)
		throw new Error(`${missing.length} of ${active.length} ${kinds[kind].label}s are missing`);

	const confirmed = (id: string, state: string | null): string | null => {
		const seen = pending[id]?.state === state ? pending[id] : { since: date, state };
		if (now.getTime() - Date.parse(seen.since) >= CONFIRMATION) return seen.since;
		result.pending[id] = seen;
		return null;
	};

	for (const id of missing) {
		const since = confirmed(id, null);
		if (since) result.changes[id] = { ...records[id], removedAt: since };
	}

	for (const { id, name, image } of live) {
		const record = records[id];
		const current = { [field]: name, ...(image && { image }) };

		if (!record) {
			result.changes[id] = { ...current, addedAt: date, removedAt: null };
			continue;
		}

		const oldImage = record.image;
		const redrawn = !!image && !!oldImage && oldImage !== image;
		const history = [...(record.history ?? [])];
		if (isRemoved(record)) {
			history.push({ type: 'removed', date: record.removedAt }, { type: 'restored', date });
			result.changes[id] = {
				...record,
				...current,
				...(redrawn && { animated: undefined }),
				removedAt: null,
				removed: undefined,
				history
			};
			continue;
		}

		const oldName = record[field] ?? null;
		if (oldName === name && !redrawn) continue;

		const since = confirmed(id, `${name}\n${image ?? ''}`);
		if (!since) continue;
		if (oldName !== name)
			history.push({ type: 'renamed', date: since, from: oldName, to: name });
		if (redrawn) history.push({ type: 'redrawn', date: since, from: oldImage, to: image });
		result.changes[id] = {
			...record,
			...current,
			...(redrawn && { animated: undefined }),
			history
		};
	}

	return result;
}

interface Live extends RecordedItem {
	file: string;
	animated?: boolean;
	type?: string | null;
	setId?: string;
	/** Key in the remote dates */
	dateKey: string;
}

async function liveItems(kind: RecordKind, entry: ServerEntry): Promise<Live[]> {
	if (kind !== 'badges') {
		const emotes = await (kind === 'specials' ? entry.specialEmotes?.() : entry.globalEmotes());
		return (emotes ?? []).map(({ id, name, image, animated, type, setId }) => ({
			id,
			name,
			...(!entry.meta.emoteImage && { image }),
			file: image,
			animated,
			...(kind === 'specials' && { type, setId }),
			dateKey: id
		}));
	}

	const badges = (await entry.globalBadges?.(createTranslator(defaultLocale))) ?? [];
	return badges.map(({ id, version, title, image, animated }) => ({
		id: badgeRecordId({ id, version }),
		name: title,
		image,
		file: image,
		animated,
		dateKey: `${id}/${version}`
	}));
}

async function track(kind: RecordKind, entry: ServerEntry): Promise<TrackedRecords> {
	const { id: provider, meta, dates } = entry;
	const { noun, scope } = kinds[kind];
	const bundled = bundledRecords(kind, provider) ?? {};
	const previous = await peek<TrackedRecords>(cacheKey(kind, provider));

	// The bundled record wins once it says the same
	const changes = Object.fromEntries(
		Object.entries(previous?.changes ?? {}).filter(
			([id, record]) => !sameState(kind, bundled[id], record)
		)
	);

	const live = await liveItems(kind, entry);

	const found = compareRecords(
		kind,
		live,
		{ ...bundled, ...changes },
		previous?.pending ?? {},
		new Date(),
		dates?.partial?.includes(kind)
	);

	const added = live.filter(({ id }) => found.changes[id] && !bundled[id] && !changes[id]);
	if (added.length) {
		const remote = { emotes: dates?.globalEmotes, badges: dates?.globalBadges, specials: null }[
			kind
		];
		const index = await remote?.().catch(() => null);
		await Promise.all(
			added.map(async ({ id, type, setId, dateKey }) => {
				const record = found.changes[id];
				const uploaded =
					(kind !== 'badges' && (await dates?.emoteAdded?.(id).catch(() => null))) ||
					index?.[dateKey];
				if (uploaded && uploaded < record.addedAt!) record.addedAt = uploaded;
				if (type) record.type = type;
				if (setId) record.setId = setId;
				record.source = meta.name;
			})
		);
	}

	Object.assign(changes, found.changes);
	// New items and images, and the ones whose file could not be read before
	await Promise.all(
		live.map(async ({ id, file, animated }) => {
			const record = changes[id];
			if (!record || record.animated != null) return;
			const motion = animated ?? (await imageAnimated(file));
			if (motion != null) changes[id] = { ...record, animated: motion };
		})
	);

	const publish = kind === 'badges' ? config.git.publishBadges : config.git.publishEmotes;
	if (publish && Object.keys(changes).length) {
		publishRecords(kind, provider, meta.name, changes).then(
			(title) => title && log.info(scope, `Published "${title}"`),
			(err: unknown) =>
				log.warn(scope, `Could not publish the ${noun} changes of ${provider}`, err)
		);
	}

	return { changes, pending: found.pending };
}

/** Compares a provider's global or special items with its records, at most every `maxAge` ms */
export const trackRecords = (kind: RecordKind, entry: ServerEntry, maxAge: number) =>
	revalidate(cacheKey(kind, entry.id), policy, () => track(kind, entry), { maxAge });

const changeTypes = ['added', 'removed', 'restored', 'renamed', 'redrawn'] as const;

interface Change {
	type: (typeof changeTypes)[number];
	name: string;
	from?: string | null;
}

const templates: Record<Change['type'], (items: string, provider: string) => string> = {
	added: (items, provider) => `add new ${provider} ${items}`,
	removed: (items, provider) => `mark ${provider} ${items} as removed`,
	restored: (items, provider) => `restore ${provider} ${items}`,
	renamed: (items, provider) => `rename ${provider} ${items}`,
	redrawn: (items, provider) => `update the image of ${provider} ${items}`
};

export function recordsCommitMessage(
	kind: RecordKind,
	provider: string,
	changes: Change[]
): string {
	const describe = ({ type, name, from }: Change) =>
		type === 'renamed' ? `${from} to ${name}` : name;
	const label = `${kinds[kind].label}${changes.length === 1 ? '' : 's'}`;
	const prefix = `${changes.some(({ type }) => type === 'added') ? 'feat' : 'chore'}(${kinds[kind].noun}s): `;
	const groups = changeTypes.flatMap((type) => {
		const count = changes.filter((change) => change.type === type).length;
		return count ? [{ type, count }] : [];
	});

	if (groups.length === 1) {
		const template = templates[groups[0].type];
		const names = changes.map(describe);
		return commitMessage(
			prefix + template(`${label} ${new Intl.ListFormat('en').format(names)}`, provider),
			prefix + template(`${label} (${names.length})`, provider),
			names
		);
	}

	const summary = groups.map(({ type, count }) => `${count} ${type}`).join(', ');
	const body = changes.map((change) => `- ${change.type}: ${describe(change)}`).join('\n');
	return `${prefix}update ${provider} ${label} (${summary})\n\n${body}`;
}

function changeType(
	kind: RecordKind,
	from: GlobalRecord | undefined,
	to: GlobalRecord
): Change['type'] {
	if (!from) return 'added';
	if (isRemoved(from) !== isRemoved(to)) return isRemoved(to) ? 'removed' : 'restored';
	const { name } = kinds[kind];
	return from[name] === to[name] ? 'redrawn' : 'renamed';
}

/** Publishes the records the repository does not have yet, see `publishJson` */
export function publishRecords(
	kind: RecordKind,
	provider: string,
	providerName: string,
	changes: GlobalRecords,
	cwd?: string
): Promise<string | null> {
	const { name, file: fileName } = kinds[kind];
	const path = `src/lib/providers/${provider}/data/${fileName}.json`;

	return publishJson(
		[path],
		({ [path]: file }) => {
			const records = file as GlobalRecords;
			const pending = Object.entries(changes).filter(
				([id, record]) => !sameState(kind, records[id], record)
			);
			if (!pending.length) return null;

			const summary = pending.map(([id, record]) => ({
				type: changeType(kind, records[id], record),
				name: record[name] ?? id,
				from: records[id]?.[name]
			}));
			for (const [id, record] of pending) records[id] = record;

			return {
				message: recordsCommitMessage(kind, providerName, summary),
				files: { [path]: inDateOrder(records) }
			};
		},
		cwd
	);
}
