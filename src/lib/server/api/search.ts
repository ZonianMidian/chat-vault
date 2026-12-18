import {
	MAX_QUERY_LENGTH,
	parseEmoteSearch,
	searchProviders,
	emoteFormats,
	emoteSorts,
	MAX_LIMIT
} from '#lib/emotes/search.ts';
import {
	parseChannelSearch,
	MAX_CHANNEL_QUERY,
	channelPlatforms,
	channelSorts
} from '#lib/channels/search.ts';
import { requireParam } from '#lib/server/params.ts';
import { RequestError } from '#lib/server/http.ts';
import { provider } from './params';

function validate(valid: boolean) {
	if (!valid) throw new RequestError(400, 'status.400');
}

function checkedParams(
	url: URL,
	field: 'providers' | 'platforms',
	supported: readonly string[],
	sorts: readonly string[],
	length: number
) {
	const params = new URLSearchParams(url.searchParams);
	const q = params.get('q');
	if (q) validate(requireParam(q).length <= length);
	const sort = params.get('sort');
	if (sort !== null) validate(sorts.includes(sort));
	const chosen = params.get(field);
	if (chosen !== null) {
		const names = requireParam(chosen).split(',').map(provider);
		validate(names.every((name) => supported.includes(name)));
		params.set(field, names.join(','));
	}
	const cursor = params.get('cursor');
	if (cursor !== null) validate(/^[\w-]{1,2000}$/.test(cursor));
	return { params, cursor };
}

export function emoteSearch(url: URL) {
	const { params, cursor } = checkedParams(
		url,
		'providers',
		searchProviders,
		emoteSorts,
		MAX_QUERY_LENGTH
	);
	const format = params.get('format');
	if (format !== null) validate(emoteFormats.some((value) => value === format));
	const limit = params.get('limit');
	if (limit !== null) validate(/^[1-9]\d*$/.test(limit) && Number(limit) <= MAX_LIMIT);
	for (const name of ['personal', 'zero_width', 'exact']) {
		const value = params.get(name);
		if (value !== null) validate(['0', '1', 'true', 'false'].includes(value));
	}
	return { options: parseEmoteSearch(params), cursor };
}

export function channelSearch(url: URL) {
	const { params, cursor } = checkedParams(
		url,
		'platforms',
		channelPlatforms,
		channelSorts,
		MAX_CHANNEL_QUERY
	);
	return { options: parseChannelSearch(params), cursor };
}
