import { readPreferences } from './preferences.svelte';
import { expect, it } from 'vitest';

const read = (cookies: Record<string, string>) => readPreferences((name) => cookies[name]);

it('reads what the visitor chose', () => {
	expect(
		read({
			motion: '0',
			counts: '1',
			logos: '0',
			blur: '0',
			'readable-colors': '0',
			sort: 'uses-desc',
			show: 'static.zero-width'
		})
	).toEqual({
		motion: false,
		counts: true,
		logos: false,
		blur: false,
		readableColors: false,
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
		readableColors: true,
		sort: 'default',
		filters: []
	});
});
