import {
	defaultEmoteSearch,
	emoteSearchParams,
	parseEmoteSearch,
	MAX_QUERY_LENGTH,
	MAX_LIMIT
} from './emotes/search';
import { defaultChannelSearch, channelSearchParams, parseChannelSearch } from './channels/search';
import { describe, expect, it } from 'vitest';

describe('emote search options', () => {
	it('falls back to the defaults for missing or invalid values', () => {
		const options = parseEmoteSearch(
			new URLSearchParams('providers=myspace&format=gif&sort=random&limit=-3')
		);
		expect(options).toEqual(defaultEmoteSearch);
		expect(emoteSearchParams(options).toString()).toBe('');
	});

	it('round-trips customised options through the URL', () => {
		const params = new URLSearchParams(
			'q=pog&providers=ffz,7tv,ffz&format=animated&zero_width=1&exact=true&sort=name-desc&limit=20'
		);
		const options = parseEmoteSearch(params);

		expect(options).toMatchObject({
			query: 'pog',
			providers: ['ffz', '7tv'],
			format: 'animated',
			zeroWidth: true,
			personal: false,
			exact: true,
			sort: 'name-desc',
			limit: 20
		});
		expect(parseEmoteSearch(emoteSearchParams(options))).toEqual({
			...options,
			providers: ['7tv', 'ffz']
		});
	});

	it('caps the query and the page size', () => {
		const options = parseEmoteSearch(
			new URLSearchParams({ q: 'a'.repeat(MAX_QUERY_LENGTH + 10), limit: '9999' })
		);
		expect(options.query).toHaveLength(MAX_QUERY_LENGTH);
		expect(options.limit).toBe(MAX_LIMIT);
	});
});

describe('channel search options', () => {
	it('falls back to the defaults for invalid values', () => {
		expect(parseChannelSearch(new URLSearchParams('platforms=myspace&sort=random'))).toEqual(
			defaultChannelSearch
		);
	});

	it('keeps the platform order and round-trips through the URL', () => {
		const options = parseChannelSearch(new URLSearchParams('q=zonian&platforms=youtube,kick'));

		expect(options.platforms).toEqual(['kick', 'youtube']);
		expect(parseChannelSearch(channelSearchParams(options))).toEqual(options);
	});
});
