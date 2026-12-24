import type { Item } from './items';

import { escapeMarkdown, writeEmbed, link } from './embed';
import { describe, expect, it } from 'vitest';

const origin = 'https://vault.example';
const item: Item = {
	kind: 'emote',
	provider: '7tv',
	name: 'Wave_(1)',
	label: 'Animated 7TV emote',
	notice: null,
	path: '/emote/7tv/1',
	image: 'https://cdn.example/4x.webp',
	hidden: false,
	animated: true,
	facts: [
		[{ kind: 'animated' }, { kind: 'owner', text: 'a_b', path: '/channel/twitch/a_b' }],
		[{ kind: 'created', date: new Date('2024-01-01T00:00:00Z') }]
	],
	description: null,
	source: 'https://7tv.app/emotes/1',
	color: null,
	images: []
};
const images = { thumbnail: item.image, picture: null };
const write = (changes: Partial<Item> = {}) =>
	writeEmbed({ ...item, ...changes }, images, { origin, accent: '#0102FF' });

describe('previews on Discord', () => {
	it('hides images nobody approved', () => {
		const [section] = JSON.parse(write({ hidden: true })).component.components;
		expect(section.accessory.spoiler).toBe(true);
	});

	it('fits in the limit of Discord', () => {
		const text = '字*'.repeat(400);
		const embed = write({
			name: text,
			description: text,
			facts: [Array.from({ length: 4 }, () => ({ kind: 'artist' as const, text }))]
		});
		expect(Buffer.byteLength(embed)).toBeLessThanOrEqual(3000);
	});

	it('does not let names format the text', () => {
		expect(escapeMarkdown('[a](b) <@1>\n# x')).toBe('\\[a\\]\\(b\\) \\<\\@1\\> \\# x');
	});

	it('escapes only the names that can not go in a link', () => {
		expect(link('caseoh_', 'https://x.example')).toBe('[caseoh_](https://x.example)');
		expect(link('_a_', 'https://x.example')).toBe('\\_a\\_');
		expect(link('[a](b)', 'https://x.example')).toBe('\\[a\\]\\(b\\)');
	});
});
