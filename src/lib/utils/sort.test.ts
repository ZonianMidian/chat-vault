import {
	availableSortModes,
	type SortFields,
	parseSortMode,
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

it('sorts by name in both directions, with the numbers in order', () => {
	const names = ['alpha', 'Beta', 'Ñandú', 'Oso', 'Tier 2', 'Tier 10', 'zeta'];
	expect(titles('name-asc')).toEqual(names);
	expect(titles('name-desc')).toEqual(names.toReversed());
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

it('sorts by date added, with the undated ones as the oldest by ID', () => {
	const emotes = [
		{ id: '86' },
		{ id: '900', createdAt: '2015-01-01T00:00:00Z' },
		{ id: '9' },
		{ id: 'emotesv2_a', createdAt: '2024-01-01T00:00:00Z' },
		{ id: 'emotesv2_b' },
		{ id: '110', createdAt: '2012-01-01T00:00:00Z' },
		{ id: '25' }
	];
	const ids = (mode: SortMode) =>
		sortItems(emotes, mode, {
			name: ({ id }) => id,
			date: ({ createdAt }) => createdAt,
			id: ({ id }) => id
		}).map(({ id }) => id);

	const oldest = ['9', '25', '86', 'emotesv2_b', '110', '900', 'emotesv2_a'];
	expect(ids('date-asc')).toEqual(oldest);
	expect(ids('date-desc')).toEqual(oldest.toReversed());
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

it('ignores the modes that do not exist', () => {
	expect(parseSortMode('uses-asc')).toBe('uses-asc');
	expect(parseSortMode('date-desc')).toBe('date-desc');
	expect(parseSortMode('random')).toBe('default');
	expect(parseSortMode(null)).toBe('default');
	expect(parseSortMode(undefined)).toBe('default');
});
