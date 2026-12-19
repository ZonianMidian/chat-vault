import type { EmoteSearchOptions, EmoteSearchResult, SearchEmote } from '#lib/emotes/search.ts';
import type { ProviderId } from '#lib/providers/index.ts';
import type { UsageCounts } from '../providers/types';
import type { PageRequest } from './pages';

import {
	defaultEmoteSearch,
	MAX_QUERY_LENGTH,
	searchProviders,
	supportsSearch,
	sortField,
	MAX_LIMIT,
	PAGE_SIZE
} from '#lib/emotes/search.ts';
import { type LateUsage, USAGE_DEADLINE, countsFor, withUses } from '../metadata/usage';
import { encodeCursor, interleave, readCursor, relevance, collator } from '../search';
import { type TopEmotes, getTopEmotes } from '../sources/lurkology';
import { DeadlineError, withDeadline } from '#lib/server/cache.ts';
import { ProviderError, RequestError } from '#lib/server/http.ts';
import { emoteIdCandidates } from '#lib/emotes/getEmoteByLink.ts';
import { withEmoteDates, globalDates } from '../metadata/dates';
import { getServerProvider } from '../providers';
import { log } from '#lib/server/logger.ts';
import { fetchEmote } from './fetchEmote';

type Cursor = Partial<Record<ProviderId, string>>;

/** ms before a slow provider is left out of the page (its cache still fills) */
const PROVIDER_BUDGET = 8000;

function normalize(options: Partial<EmoteSearchOptions>): EmoteSearchOptions {
	const merged = { ...defaultEmoteSearch, ...options };
	const providers = searchProviders.filter((name) => merged.providers.includes(name));
	const limit = Math.trunc(merged.limit);

	return {
		...merged,
		query: merged.query.trim().slice(0, MAX_QUERY_LENGTH),
		providers: providers.length ? providers : [...searchProviders],
		limit: limit > 0 ? Math.min(limit, MAX_LIMIT) : defaultEmoteSearch.limit
	};
}

function decodeCursor(value: string): Cursor {
	try {
		const parsed = readCursor(value);

		if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
			return Object.fromEntries(
				Object.entries(parsed).filter(
					([name, next]) => searchProviders.includes(name) && typeof next === 'string'
				)
			) as Cursor;
		}
	} catch {
		// Invalid cursor: fall through to the 400
	}

	throw new RequestError(400, 'status.400');
}

function accepts(emote: SearchEmote, options: EmoteSearchOptions): boolean {
	const field = sortField(options.sort);
	const query = options.query.toLowerCase();

	if (options.format !== 'all' && emote.animated !== (options.format === 'animated')) {
		return false;
	}
	if (options.zeroWidth && !emote.zero_width) return false;
	if (options.exact && query && emote.name.toLowerCase() !== query) return false;
	if (field === 'owner' && !emote.owner) return false;
	if (field === 'date' && !emote.createdAt) return false;

	return true;
}

const keyOf = (emote: SearchEmote): string => `${emote.provider}:${emote.id}`;

/** Merges duplicates (link lookup + search), later non-empty fields win */
function combine(emotes: SearchEmote[]): SearchEmote[] {
	const byKey = new Map<string, SearchEmote>();

	for (const emote of emotes) {
		const known = byKey.get(keyOf(emote));

		if (!known) {
			byKey.set(keyOf(emote), { ...emote });
			continue;
		}

		Object.assign(
			known,
			Object.fromEntries(Object.entries(emote).filter(([, value]) => value != null))
		);
	}

	return [...byKey.values()];
}

function compare(options: EmoteSearchOptions): (a: SearchEmote, b: SearchEmote) => number {
	const field = sortField(options.sort);
	const direction = options.sort.endsWith('-desc') ? -1 : 1;

	const byName = (a: SearchEmote, b: SearchEmote) => collator.compare(a.name, b.name);

	return (a, b) => {
		if (field === 'owner') {
			return direction * collator.compare(a.owner ?? '', b.owner ?? '') || byName(a, b);
		}
		if (field === 'date') {
			return direction * (Date.parse(a.createdAt ?? '') - Date.parse(b.createdAt ?? ''));
		}

		return direction * byName(a, b);
	};
}

function arrange(lists: SearchEmote[][], options: EmoteSearchOptions): SearchEmote[] {
	if (options.sort !== 'relevance') {
		return lists.flat().sort(compare(options));
	}

	if (!options.query) return interleave(lists);

	const term = options.query.toLowerCase();
	const size = Math.max(1, ...lists.map((list) => list.length));

	return lists
		.flatMap((list) =>
			list.map((emote, position) => ({
				emote,
				score: relevance(term, emote.name.toLowerCase(), position, size)
			}))
		)
		.sort((a, b) => b.score - a.score)
		.map(({ emote }) => emote);
}

function withinBudget<T>(provider: string, task: Promise<T>): Promise<T> {
	return withDeadline(
		task,
		PROVIDER_BUDGET,
		() => new ProviderError(`[Search] ${provider} is still loading`, 504)
	);
}

/**
 * Lurkology's top emotes of the week, with their uses. `deadline` keeps a cold cache from slowing
 * a search.
 */
function topEmotes(
	deadline?: number,
	late?: { usage: LateUsage; providers: ProviderId[] }
): Promise<TopEmotes | null> {
	const top = getTopEmotes();
	const task = deadline
		? withDeadline(top, deadline, () => new DeadlineError('Lurkology top emotes', deadline))
		: top;

	return task.catch((err) => {
		if (!(err instanceof DeadlineError)) {
			log.warn('Search', 'Lurkology is unavailable, showing provider trends only', err);
		} else if (late) {
			const counts = top.then(usageOf);
			for (const name of late.providers) {
				late.usage.add(
					name,
					counts.then((all) => usesOf(all, name))
				);
			}
		}
		return null;
	});
}

function withoutUses(emote: SearchEmote): SearchEmote {
	if (emote.uses === undefined) return emote;
	const copy = { ...emote };
	delete copy.uses;
	return copy;
}

/** The entries of `provider`'s emotes in `counts` */
function usesOf(counts: UsageCounts | null, provider: string): UsageCounts | null {
	if (!counts) return null;
	const prefix = `${provider}:`;
	return Object.fromEntries(Object.entries(counts).filter(([key]) => key.startsWith(prefix)));
}

/** Uses by `provider:id` from Lurkology's top lists */
function usageOf(top: TopEmotes | null): UsageCounts | null {
	if (!top) return null;

	const counts: UsageCounts = {};
	for (const emote of [...top.trending, ...Object.values(top.byProvider).flat()]) {
		if (emote.uses) counts[keyOf(emote)] = emote.uses;
	}

	return counts;
}

async function emotesById(options: EmoteSearchOptions): Promise<SearchEmote[]> {
	const candidates = emoteIdCandidates(options.query).filter(({ provider }) =>
		options.providers.includes(provider)
	);

	const found = await Promise.allSettled(
		candidates.map((ref) => withinBudget(ref.provider, fetchEmote(ref)))
	);

	return found.flatMap((result) => {
		if (result.status !== 'fulfilled') return [];
		const emote = result.value;

		return [
			{
				id: emote.id,
				name: emote.name,
				image: emote.images.at(-1) ?? '',
				owner: emote.owner?.username ?? null,
				zero_width: emote.zero_width,
				animated: emote.animated,
				approved: emote.approved,
				createdAt: emote.createdAt ? new Date(emote.createdAt).toISOString() : null,
				provider: emote.provider
			}
		];
	});
}

/** With `late`, uses that miss their deadline are streamed to the page */
export async function searchEmotes(
	search: Partial<EmoteSearchOptions> = {},
	after: string | null = null,
	late?: LateUsage
): Promise<EmoteSearchResult> {
	const options = normalize(search);
	const trending = !options.query;
	const firstPage = after === null;

	const supported = options.providers.filter((name) => supportsSearch(name, options));
	const skipped = options.providers.filter((name) => !supported.includes(name));

	const cursor: Cursor = firstPage
		? Object.fromEntries(supported.map((name) => [name, '']))
		: decodeCursor(after);
	const providers = supported.filter((name) => cursor[name] !== undefined);

	const count = firstPage ? options.limit : Math.ceil(PAGE_SIZE / Math.max(1, providers.length));

	const listsTop = firstPage && trending && !options.personal;

	const [top, dates, byId, results] = await Promise.all([
		providers.length
			? topEmotes(listsTop ? undefined : USAGE_DEADLINE, late && { usage: late, providers })
			: null,
		globalDates('globalEmotes', providers),
		firstPage && !trending ? emotesById({ ...options, providers: supported }) : [],
		Promise.allSettled(
			providers.map((name) => {
				const page: PageRequest = { cursor: cursor[name] || null, count };
				const search = getServerProvider(name)?.searchEmotes;

				return withinBudget(
					name,
					search ? search(options, page) : Promise.resolve({ emotes: [], next: null })
				);
			})
		)
	]);

	const failed: ProviderId[] = [];
	const next: Cursor = {};
	const usage = usageOf(top);

	const lists = results.map((result, i) => {
		const name = providers[i];

		if (result.status === 'rejected') {
			const slow = result.reason instanceof ProviderError && result.reason.status === 504;

			if (slow) log.warn('Search', `${name} emotes took too long, they will be ready later`);
			else log.error('Search', `${name} emotes are unavailable`, result.reason);

			failed.push(name);
			next[name] = cursor[name];
		} else if (result.value.next) {
			next[name] = result.value.next;
		}

		const found = result.status === 'fulfilled' ? result.value.emotes : [];
		const extra =
			top && listsTop
				? [
						...top.trending.filter((emote) => emote.provider === name),
						...(top.byProvider[name] ?? [])
					]
				: [];

		const list = withEmoteDates(combine([...extra, ...found]), dates).filter((emote) =>
			accepts(emote, options)
		);

		late?.show(name, list.map(keyOf));

		// Counts show only when one of this provider's results was used, as in the other grids
		const counts = countsFor(list.map(keyOf), usage);
		return counts ? withUses(list, counts, keyOf) : list.map(withoutUses);
	});

	const listed = arrange(lists, options);
	const ids = new Set(byId.map(keyOf));

	return {
		emotes: [...byId, ...listed.filter((emote) => !ids.has(keyOf(emote)))],
		failed: failed.filter((name) => !lists[providers.indexOf(name)].length),
		skipped,
		next: encodeCursor(next)
	};
}
