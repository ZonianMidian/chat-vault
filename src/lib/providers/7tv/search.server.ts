import type { PageRequest, SearchPage } from '#lib/server/emotes/pages.ts';
import type { EmoteSearchOptions } from '#lib/emotes/search.ts';
import type { STVSearch } from './types';

import { fetchRange, toOffset } from '#lib/server/emotes/pages.ts';
import { compareName, ulidDate } from '#lib/utils/index.ts';
import { ProviderError } from '#lib/server/http.ts';
import { emoteImage, gql } from './shared.server';

const searchSort: Record<EmoteSearchOptions['sort'], [string, string] | null> = {
	relevance: null,
	'owner-asc': null,
	'owner-desc': null,
	'name-asc': null,
	'name-desc': null,
	'date-desc': ['UPLOAD_DATE', 'DESCENDING'],
	'date-asc': ['UPLOAD_DATE', 'ASCENDING']
};

export async function search7TVEmotes(
	options: EmoteSearchOptions,
	request: PageRequest
): Promise<SearchPage> {
	const source = '[7TV] Search';
	const query = options.query.trim();
	const [sortBy, order] = searchSort[options.sort] ?? [
		query ? 'TOP_ALL_TIME' : 'TRENDING_WEEKLY',
		'DESCENDING'
	];

	const fetchPage = async (page: number, perPage: number) => {
		const search = (await searchPage(source, query, sortBy, order, options, page, perPage))
			?.emotes?.search;
		if (
			!Array.isArray(search?.items) ||
			search.items.some(
				(item) => !item?.id || !item.flags || typeof item.defaultName !== 'string'
			)
		)
			throw new ProviderError(source, 502);
		return { items: search.items, more: page < search.pageCount };
	};

	const { items, next } = await fetchRange(
		toOffset(request.cursor),
		Math.min(request.count, 100),
		fetchPage
	);

	return {
		next: next === null ? null : String(next),
		emotes: items
			.filter((emote) => !emote.deleted)
			.map((emote) => {
				const connection = emote.owner?.mainConnection;

				return {
					id: emote.id,
					name: emote.defaultName,
					image: emoteImage(emote.id),
					owner: connection
						? compareName(connection.platformUsername, connection.platformDisplayName)
						: null,
					zero_width: emote.flags.defaultZeroWidth,
					animated: emote.flags.animated,
					createdAt: ulidDate(emote.id),
					provider: '7tv'
				};
			})
	};
}

function searchPage(
	source: string,
	query: string,
	sortBy: string,
	order: string,
	options: EmoteSearchOptions,
	page: number,
	perPage: number
): Promise<STVSearch> {
	return gql<STVSearch>(
		source,
		'EmoteSearch',
		`query EmoteSearch($query: String, $sortBy: SortBy!, $order: SortOrder!, $filters: Filters, $page: Int, $perPage: Int!) {
			emotes {
				search(
					query: $query
					tags: { tags: [], match: ANY }
					sort: { sortBy: $sortBy, order: $order }
					filters: $filters
					page: $page
					perPage: $perPage
				) {
					items {
						id
						defaultName
						deleted
						flags {
							animated
							defaultZeroWidth
						}
						owner {
							id
							mainConnection {
								platformUsername
								platformDisplayName
							}
						}
					}
					totalCount
					pageCount
				}
			}
		}`,
		{
			query: query || null,
			sortBy,
			order,
			page,
			perPage,
			filters: {
				exactMatch: options.exact && !!query,
				animated: options.format === 'all' ? undefined : options.format === 'animated',
				defaultZeroWidth: options.zeroWidth || undefined,
				approvedPersonal: options.personal || undefined
			}
		}
	);
}
