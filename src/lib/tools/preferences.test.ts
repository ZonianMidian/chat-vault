import { readPreferences } from './preferences.svelte';
import { motionAttribute } from './motion';
import { expect, it } from 'vitest';

const read = (cookies: Record<string, string>) => readPreferences((name) => cookies[name]);

it('has the default options without cookies', () => {
	expect(read({})).toEqual({
		motion: null,
		counts: false,
		logos: true,
		blur: true,
		sort: 'default',
		filters: []
	});
});

it('reads what the visitor chose', () => {
	expect(
		read({
			motion: '0',
			counts: '1',
			logos: '0',
			blur: '0',
			sort: 'uses-desc',
			show: 'static.zero-width'
		})
	).toEqual({
		motion: false,
		counts: true,
		logos: false,
		blur: false,
		sort: 'uses-desc',
		filters: ['zero-width', 'static']
	});
	expect(read({ motion: '1' }).motion).toBe(true);
});

it('ignores values it does not understand', () => {
	expect(
		read({ motion: 'yes', counts: 'true', sort: 'random', show: 'everything', blur: 'no' })
	).toEqual({
		motion: null,
		counts: false,
		logos: true,
		blur: true,
		sort: 'default',
		filters: []
	});
});

it('writes the motion attribute only when the visitor chose one', () => {
	expect(motionAttribute(null)).toBe('');
	expect(motionAttribute(true)).toBe('data-motion="on"');
	expect(motionAttribute(false)).toBe('data-motion="off"');
});
