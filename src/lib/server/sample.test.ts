import { seededSample, sampleEach } from './sample';
import { describe, expect, it } from 'vitest';

describe('sample', () => {
	it('repeats the choice of a seed', () => {
		const items = Array.from({ length: 40 }, (_, id) => ({ provider: id % 2 ? 'a' : 'b', id }));
		const pick = (seed: string, list = items) => sampleEach(list, 6, seededSample(seed));
		expect(pick('1', items.toReversed())).toEqual(pick('1'));
		expect(pick('2')).not.toEqual(pick('1'));
	});

	it('represents every provider', () => {
		const items = ['a', 'a', 'a', 'a', 'b', 'c'].map((provider, id) => ({ provider, id }));
		const picked = sampleEach(items, 4);
		expect(picked).toHaveLength(4);
		expect(new Set(picked.map(({ provider }) => provider))).toEqual(new Set(['a', 'b', 'c']));
	});

	it('varies which providers get the places left over', () => {
		const items = Array.from({ length: 60 }, (_, id) => ({ provider: 'abc'[id % 3], id }));
		const repeated = Array.from({ length: 30 }, (_, seed) => {
			const picked = sampleEach(items, 4, seededSample(`${seed}`));
			const counts = Map.groupBy(picked, ({ provider }) => provider);
			return [...counts].find(([, { length }]) => length === 2)?.[0];
		});
		expect(new Set(repeated)).toEqual(new Set(['a', 'b', 'c']));
	});
});
