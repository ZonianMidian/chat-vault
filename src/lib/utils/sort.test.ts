import {
	availableSortModes,
	type SortFields,
	parseSortMode,
	effectiveSort,
	type SortMode,
	sortItems
} from './sort';
import { expect, it } from 'vitest';

interface Item {
	title: string;
	uses?: number | null;
	createdAt?: string | null;
}

const items: Item[] = [
	{ title: 'zeta', createdAt: 'nope' },
	{ title: 'Tier 10', uses: 5, createdAt: '2021-05-01T00:00:00Z' },
	{ title: 'Ñandú', uses: 0, createdAt: '2019-01-01T00:00:00Z' },
	{ title: 'Tier 2', uses: 5 },
	{ title: 'alpha', uses: null },
	{ title: 'Beta', uses: 0, createdAt: '2023-03-03T00:00:00Z' },
	{ title: 'Oso', uses: 30, createdAt: null }
];

const fields: SortFields<Item> = {
	name: (item) => item.title,
	uses: (item) => item.uses,
	date: (item) => item.createdAt
};

const titles = (mode: SortMode) => sortItems(items, mode, fields, 'es').map(({ title }) => title);

it('keeps the order of the provider by default, in a new array', () => {
	const sorted = sortItems(items, 'default', fields);
	expect(sorted).toEqual(items);
	expect(sorted).not.toBe(items);
});

it('sorts by name in both directions, with the numbers in order', () => {
	const names = ['alpha', 'Beta', 'Ñandú', 'Oso', 'Tier 2', 'Tier 10', 'zeta'];
	expect(titles('name-asc')).toEqual(names);
	expect(titles('name-desc')).toEqual(names.toReversed());
});

it('understands the thousands of both languages', () => {
	const bits = ['1 Bit', '100 Bits', '1.000 Bits', '25,000 Bits', '1.000.000 Bits'];
	const shuffled = bits.toReversed().map((title) => ({ title }));
	expect(sortItems(shuffled, 'name-asc', fields, 'es').map(({ title }) => title)).toEqual(bits);
});

it('sorts by uses, with the ties by name and the unknown ones last in their order', () => {
	expect(titles('uses-desc')).toEqual([
		'Oso',
		'Tier 2',
		'Tier 10',
		'Beta',
		'Ñandú',
		'zeta',
		'alpha'
	]);
	expect(titles('uses-asc')).toEqual([
		'Beta',
		'Ñandú',
		'Tier 2',
		'Tier 10',
		'Oso',
		'zeta',
		'alpha'
	]);
});

it('sorts by creation date, with invalid or missing dates last in their order', () => {
	const unknown = ['zeta', 'Tier 2', 'alpha', 'Oso'];
	expect(titles('date-desc')).toEqual(['Beta', 'Tier 10', 'Ñandú', ...unknown]);
	expect(titles('date-asc')).toEqual(['Ñandú', 'Tier 10', 'Beta', ...unknown]);
});

it('accepts Date objects', () => {
	const dated = [
		{ title: 'old', createdAt: new Date('2000-01-01') },
		{ title: 'new', createdAt: new Date('2020-01-01') }
	];
	const sorted = sortItems(dated, 'date-desc', {
		name: (item) => item.title,
		date: (item) => item.createdAt
	});
	expect(sorted.map(({ title }) => title)).toEqual(['new', 'old']);
});

it('only offers the orders the data supports', () => {
	const names = [{ title: 'a' }, { title: 'b' }];
	expect(availableSortModes(names, { name: (item) => item.title })).toEqual([
		'default',
		'name-asc',
		'name-desc'
	]);
	expect(availableSortModes(names, fields as SortFields<{ title: string }>)).toEqual([
		'default',
		'name-asc',
		'name-desc'
	]);
	expect(availableSortModes(items, fields)).toHaveLength(7);
	expect(availableSortModes([{ title: 'a', uses: 3 }], fields)).toEqual([
		'default',
		'name-asc',
		'name-desc',
		'uses-desc',
		'uses-asc'
	]);
});

it('falls back to the default order when the saved one is not available', () => {
	expect(effectiveSort('uses-desc', ['default', 'name-asc'])).toBe('default');
	expect(effectiveSort('name-asc', ['default', 'name-asc'])).toBe('name-asc');
});

it('ignores the modes that do not exist', () => {
	expect(parseSortMode('uses-asc')).toBe('uses-asc');
	expect(parseSortMode('date-desc')).toBe('date-desc');
	expect(parseSortMode('random')).toBe('default');
	expect(parseSortMode(null)).toBe('default');
	expect(parseSortMode(undefined)).toBe('default');
});

it('sorts by popularity only when the list has it', () => {
	const popular = [{ title: 'a', channels: 3 }, { title: 'b', channels: 90 }, { title: 'c' }];
	const byChannels: SortFields<(typeof popular)[number]> = {
		name: (item) => item.title,
		channels: (item) => item.channels
	};

	expect(sortItems(popular, 'channels-desc', byChannels).map(({ title }) => title)).toEqual([
		'b',
		'a',
		'c'
	]);
	expect(availableSortModes(popular, byChannels)).toContain('channels-asc');
	expect(availableSortModes(items, fields)).not.toContain('channels-desc');
});
