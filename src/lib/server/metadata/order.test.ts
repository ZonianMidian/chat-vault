import { inDateOrder } from './order';
import { expect, it } from 'vitest';

const added = (addedAt: string | null) => ({ addedAt });

it('sorts by date, with the numeric IDs first and the undated records before the rest', () => {
	const records = {
		emotesv2_new: added('2024-01-01T00:00:00.000Z'),
		emotesv2_tie: added('2022-01-01T00:00:00.000Z'),
		emotesv2_old: added('2022-01-01T00:00:00.000Z'),
		emotesv2_unknown: added(null),
		'86': added('2025-01-01T00:00:00.000Z'),
		'25': added(null)
	};

	expect(inDateOrder(records).map(([id]) => id)).toEqual([
		'25',
		'86',
		'emotesv2_unknown',
		'emotesv2_tie',
		'emotesv2_old',
		'emotesv2_new'
	]);
});

it('places by date a numeric ID out of sequence', () => {
	const records = {
		'10': added('2019-01-01T00:00:00.000Z'),
		'11': added('2020-02-01T00:00:00.000Z'),
		'12': added('2020-06-01T00:00:00.000Z'),
		'13': added('2020-05-30T00:00:00.000Z'),
		'14': added('2021-05-01T00:00:00.000Z'),
		'98': added('2020-03-01T00:00:00.000Z'),
		'99': added('2020-03-01T00:00:00.000Z')
	};

	expect(inDateOrder(records).map(([id]) => id)).toEqual([
		'10',
		'11',
		'98',
		'99',
		'12',
		'13',
		'14'
	]);
});
