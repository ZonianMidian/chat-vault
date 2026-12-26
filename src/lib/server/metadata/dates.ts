import type { RecordKind, DateIndex } from '../providers/types';
import type { Badges, Emotes } from '#lib/types/common.ts';

import { baseEmoteId, getProvider } from '#lib/providers/index.ts';
import { DeadlineError, withDeadline } from '../cache';
import { toIsoDate } from '#lib/utils/index.ts';
import { badgeRecordId } from './records';
import { providers } from '../providers';
import { log } from '../logger';

/** ms a page waits for remote dates; the request keeps running and fills the cache */
const DATES_DEADLINE = 1500;

/** Dates from a provider's `dates.globalEmotes` or `dates.globalBadges`, by provider */
export type RemoteDates = Record<string, DateIndex | null>;

function indexLocal(): Record<RecordKind, Map<string, string>> {
	const index = {
		emotes: new Map<string, string>(),
		badges: new Map<string, string>(),
		specials: new Map<string, string>()
	};

	for (const { id, dates } of providers) {
		for (const kind of ['emotes', 'badges', 'specials'] as const) {
			for (const [itemId, entry] of Object.entries(dates?.local?.[kind] ?? {})) {
				const added = toIsoDate(entry?.addedAt);
				if (added) index[kind].set(`${id}:${itemId}`, added);
			}
		}
	}

	return index;
}

const local = indexLocal();

const idDate = (provider: string, id: string): null | string =>
	getProvider(provider)?.emoteDate?.(id) ?? null;

/**
 * Runs each listed provider's `dates.<kind>` hook, providers without one are left out, and one
 * that fails or is slower than `deadline` gets `null`
 */
export async function globalDates(
	kind: 'globalEmotes' | 'globalBadges',
	ids: readonly string[],
	deadline = DATES_DEADLINE
): Promise<RemoteDates> {
	const load = (id: string, hook: () => Promise<DateIndex>) =>
		withDeadline(
			hook(),
			deadline,
			() => new DeadlineError(`${id} ${kind} dates`, deadline)
		).catch((err: unknown): null => {
			log.debug('Dates', `The ${kind} dates of ${id} are unavailable`, err);
			return null;
		});

	const entries = await Promise.all(
		providers.flatMap(({ id, dates }) => {
			const hook = ids.includes(id) ? dates?.[kind] : undefined;
			return hook ? [load(id, hook).then((value) => [id, value] as const)] : [];
		})
	);

	return Object.fromEntries(entries);
}

type Dated = Pick<Badges | Emotes, 'createdAt' | 'id' | 'provider'>;

function withDates<T extends Dated>(
	list: T[],
	resolve: (item: T) => null | string | undefined
): T[] {
	let changed = false;

	const result = list.map((item) => {
		if (item.createdAt) return item;

		const createdAt = resolve(item);
		if (!createdAt) return item;

		changed = true;
		return { ...item, createdAt };
	});

	return changed ? result : list;
}

/** Fills `createdAt` from the ID, the bundled dates, then `remote`, provider dates win */
export const withEmoteDates = <T extends Emotes>(
	list: T[],
	remote: RemoteDates | null = null
): T[] =>
	withDates(list, ({ id, provider }) => {
		const base = baseEmoteId(provider, id);
		return (
			idDate(provider, id) ??
			local.emotes.get(`${provider}:${base}`) ??
			local.specials.get(`${provider}:${base}`) ??
			remote?.[provider]?.[base]
		);
	});

export const withBadgeDates = <T extends Badges>(
	list: T[],
	remote: RemoteDates | null = null
): T[] =>
	withDates(
		list,
		({ id, provider, version }) =>
			local.badges.get(`${provider}:${badgeRecordId({ id, version })}`) ??
			remote?.[provider]?.[`${id}/${version}`]
	);
