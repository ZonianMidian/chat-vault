import { searchEmotes } from '#lib/server/emotes/searchEmotes.ts';
import { emoteSearch } from '#lib/server/api/search.ts';
import { endpoint } from '../../endpoint';

export const GET = endpoint(
	({ url }) => {
		const { options, cursor } = emoteSearch(url);
		return searchEmotes(options, cursor);
	},
	{ maxAge: 60, budget: 'search' }
);
