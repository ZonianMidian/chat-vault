import { searchChannels } from '#lib/server/channels/searchChannel.ts';
import { channelSearch } from '#lib/server/api/search.ts';
import { endpoint } from '../../endpoint';

export const GET = endpoint(
	({ url }) => {
		const { options, cursor } = channelSearch(url);
		return searchChannels(options, cursor);
	},
	{ maxAge: 30, budget: 'search' }
);
