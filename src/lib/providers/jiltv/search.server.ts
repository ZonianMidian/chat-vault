import type { PageRequest, SearchPage } from '#lib/server/emotes/pages.ts';
import type { EmoteSearchOptions } from '#lib/emotes/search.ts';
import type { JilTVEntry } from './types';

import { transformEntries, entryFields, gql } from './shared.server';
import { fetchRange, toOffset } from '#lib/server/emotes/pages.ts';
import { ProviderError } from '#lib/server/http.ts';

const MAX_PAGE = 100;

const sorts: Partial<Record<EmoteSearchOptions['sort'], string>> = {
	'date-desc': 'NEWEST',
	'date-asc': 'OLDEST',
	'name-asc': 'NAME'
};

interface JilTVSearch {
	searchEmotes: { nodes: JilTVEntry[]; total: number; page?: number };
}

export async function searchJilTVEmotes(
	options: EmoteSearchOptions,
	request: PageRequest
): Promise<SearchPage> {
	const source = '[JilTV] Search';
	const query = options.query.trim();
	const fetchPage = async (page: number, perPage: number) => {
		// JilTV clamps page to 100 and repeats page 100 for higher numbers.
		if (page > MAX_PAGE) return { items: [], more: false };
		const { searchEmotes } = await gql<JilTVSearch>(
			source,
			`query EmoteSearch($query: String!, $filter: EmoteFilter!, $sort: EmoteSort!, $page: Int!, $perPage: Int!) {
				searchEmotes(query: $query, filter: $filter, sort: $sort, page: $page, perPage: $perPage) {
					total
					page
					nodes { ${entryFields} emote { channelCount } }
				}
			}`,
			{
				query,
				page,
				perPage,
				sort: sorts[options.sort] ?? (query ? 'RELEVANCE' : 'TRENDING'),
				filter: {
					exactMatch: options.exact && !!query,
					animated: options.format === 'all' ? undefined : options.format === 'animated',
					zeroWidth: options.zeroWidth || undefined
				}
			}
		);
		if (!Array.isArray(searchEmotes?.nodes) || !Number.isInteger(searchEmotes.total))
			throw new ProviderError(source, 502);
		if (typeof searchEmotes.page === 'number' && searchEmotes.page < page) {
			return { items: [], more: false };
		}
		const { nodes, total } = searchEmotes;
		// The search index returns -1 when it cannot estimate the total.
		return {
			items: nodes,
			more:
				page < MAX_PAGE &&
				nodes.length === perPage &&
				(total === -1 || page * perPage < total)
		};
	};
	const { items, next } = await fetchRange(
		toOffset(request.cursor),
		Math.min(request.count, 100),
		fetchPage
	);
	return { emotes: transformEntries(source, items), next: next === null ? null : String(next) };
}
