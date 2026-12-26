import { availableDimensions, serializeFilters, applyFilters, parseFilters } from './filters';
import { expect, it } from 'vitest';

const emotes = [
	{ name: 'plain', animated: false, approved: true },
	{ name: 'moving', animated: true },
	{ name: 'overlay', zero_width: true, animated: false },
	{ name: 'moving-overlay', zero_width: true, animated: true },
	{ name: 'pending', approved: false, animated: true }
];

const names = (list: { name: string }[]) => list.map(({ name }) => name);

it('keeps only the items that match every filter', () => {
	expect(names(applyFilters(emotes, ['zero-width']))).toEqual(['overlay', 'moving-overlay']);
	expect(names(applyFilters(emotes, ['zero-width', 'static']))).toEqual(['overlay']);
	expect(names(applyFilters(emotes, ['regular', 'approved']))).toEqual(['plain', 'moving']);
	expect(names(applyFilters(emotes, ['unapproved']))).toEqual(['pending']);
	expect(names(applyFilters(emotes, ['unapproved', 'static']))).toEqual([]);
});

it('reads and writes the filters in a stable order', () => {
	expect(parseFilters('static.zero-width.nope.static')).toEqual(['zero-width', 'static']);
	expect(parseFilters('animated.static')).toEqual(['animated']);
	expect(parseFilters('')).toEqual([]);
	expect(parseFilters(null)).toEqual([]);
	expect(serializeFilters(['static', 'zero-width'])).toBe('zero-width.static');
	expect(serializeFilters([])).toBe('');
});

it('hides removed items unless a status is chosen', () => {
	const list = [{ name: 'here' }, { name: 'gone', deleted: true, animated: true }];

	expect(names(applyFilters(list, []))).toEqual(['here']);
	expect(names(applyFilters(list, ['animated']))).toEqual([]);
	expect(names(applyFilters(list, ['removed']))).toEqual(['gone']);
	expect(names(applyFilters(list, ['any']))).toEqual(['here', 'gone']);
	expect(availableDimensions(list)).toContain('status');
	expect(availableDimensions([list[0]])).not.toContain('status');
});
