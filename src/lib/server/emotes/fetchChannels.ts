import type { Channels } from '#lib/types/common.ts';

import { RequestError } from '#lib/server/http.ts';
import { getServerProvider } from '../providers';

export function fetchChannels(
	provider: string,
	emoteId: string,
	page: number,
	before: string | null
): Promise<Channels> {
	const entry = getServerProvider(provider);
	const fetcher = entry?.emoteChannels;
	if (!fetcher) return Promise.reject(new RequestError(400, 'error.provider'));
	if (page > (entry.meta.emoteChannels?.pageLimit ?? Infinity)) {
		return Promise.reject(new RequestError(400, 'error.page'));
	}

	return fetcher(emoteId, page, before);
}
