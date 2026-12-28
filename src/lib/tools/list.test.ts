import { readPreferences, Preferences } from './preferences.svelte';
import { beforeEach, expect, it, vi } from 'vitest';
import { ListView } from './list.svelte';

const { page } = vi.hoisted(() => ({
	page: { url: new URL('http://localhost/emote/global'), shallow: null as { url: URL } | null }
}));

vi.mock('$app/state', () => ({ page }));
vi.mock('$app/navigation', () => ({
	replaceState: (url: URL) => {
		page.shallow = { url };
	}
}));

function open(path: string): void {
	page.url = new URL(path, 'http://localhost');
	page.shallow = null;
	vi.stubGlobal('location', page.url);
}

let preferences: Preferences;
const view = () => new ListView(preferences, { shared: true });

beforeEach(() => {
	preferences = new Preferences(readPreferences((name) => (name === 'sort' ? 'name-asc' : null)));
});

it('uses the order and filters of a link without saving them', () => {
	open('/emote/global?show=removed&sort=uses-desc');
	expect(view()).toMatchObject({ sort: 'uses-desc', filters: ['removed'] });

	open('/badge/global');
	expect(view()).toMatchObject({ sort: 'name-asc', filters: [] });
});

it('saves the chosen order but not the filters', () => {
	open('/emote/global');
	const list = view();
	list.choose('motion', 'animated');
	list.chooseSort('uses-desc');
	expect(page.shallow?.url.search).toBe('?sort=uses-desc&show=animated');
	expect(list).toMatchObject({ sort: 'uses-desc', filters: ['animated'] });

	open('/badge/global');
	expect(view()).toMatchObject({ sort: 'uses-desc', filters: [] });
});
