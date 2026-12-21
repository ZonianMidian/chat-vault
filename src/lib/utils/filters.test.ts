import {
	availableDimensions,
	serializeFilters,
	activeFilters,
	applyFilters,
	chooseFilter,
	parseFilters
} from './filters';
import { expect, it } from 'vitest';

const emotes = [
	{ name: 'plain', animated: false, approved: true },
	{ name: 'moving', animated: true },
	{ name: 'overlay', zero_width: true, animated: false },
	{ name: 'moving-overlay', zero_width: true, animated: true },
	{ name: 'pending', approved: false, animated: true }
];

const names = (list: { name: string }[]) => list.map(({ name }) => name);

it('offers only the dimensions the list mixes', () => {
	expect(availableDimensions(emotes)).toEqual(['zero-width', 'approval', 'motion']);
	expect(availableDimensions([{ name: 'a' }, { name: 'b', zero_width: false }])).toEqual([]);
	expect(availableDimensions([{ zero_width: true }, { zero_width: true }])).toEqual([]);
	expect(availableDimensions([{ animated: true }, { animated: true }])).toEqual([]);
	expect(availableDimensions([])).toEqual([]);
});

it('keeps only the items that match every filter', () => {
	expect(names(applyFilters(emotes, ['zero-width']))).toEqual(['overlay', 'moving-overlay']);
	expect(names(applyFilters(emotes, ['zero-width', 'static']))).toEqual(['overlay']);
	expect(names(applyFilters(emotes, ['regular', 'approved']))).toEqual(['plain', 'moving']);
	expect(names(applyFilters(emotes, ['unapproved']))).toEqual(['pending']);
	expect(names(applyFilters(emotes, ['unapproved', 'static']))).toEqual([]);
});

it('returns a copy when no filter is active', () => {
	const result = applyFilters(emotes, []);
	expect(result).toEqual(emotes);
	expect(result).not.toBe(emotes);
});

it('allows one filter per dimension', () => {
	expect(chooseFilter(['animated'], 'motion', 'static')).toEqual(['static']);
	expect(chooseFilter(['animated'], 'zero-width', 'zero-width')).toEqual([
		'zero-width',
		'animated'
	]);
	expect(chooseFilter(['zero-width', 'animated'], 'motion', null)).toEqual(['zero-width']);
});

it('ignores saved filters that the list does not support', () => {
	expect(activeFilters(['zero-width', 'static'], ['zero-width'])).toEqual(['zero-width']);
	expect(activeFilters(['static'], [])).toEqual([]);
});

it('reads and writes the filters in a stable order', () => {
	expect(parseFilters('static.zero-width.nope.static')).toEqual(['zero-width', 'static']);
	expect(parseFilters('animated.static')).toEqual(['animated']);
	expect(parseFilters('')).toEqual([]);
	expect(parseFilters(null)).toEqual([]);
	expect(serializeFilters(['static', 'zero-width'])).toBe('zero-width.static');
	expect(serializeFilters([])).toBe('');
});

it('never includes unknown emotes or badges in either motion filter', () => {
	const unknown = [{ name: 'unknown' }, { title: 'unknown' }];
	const still = { title: 'badge', animated: false };
	const moving = { name: 'emote', animated: true };
	const items = [...unknown, still, moving];
	expect(availableDimensions(unknown)).toEqual([]);
	expect(availableDimensions([still])).toEqual([]);
	expect(availableDimensions([still, moving])).toEqual(['motion']);
	expect(applyFilters(items, ['animated'])).toEqual([moving]);
	expect(applyFilters(items, ['static'])).toEqual([still]);
});
