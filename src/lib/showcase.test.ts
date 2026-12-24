import type { Emotes } from '#lib/types/common.ts';

import { setShowcase, isMoving } from './showcase';
import { describe, expect, it } from 'vitest';

const emote = (changes: Partial<Emotes>): Emotes => ({
	id: '1',
	name: 'Wave',
	provider: '7tv',
	image: 'https://cdn.example/4x.webp',
	owner: null,
	...changes
});

describe('emotes in the previews of a set', () => {
	it('only shows files of the providers that somebody approved', () => {
		const emotes = [
			emote({ approved: false, animated: true }),
			emote({ image: '/images/emote/1.png' }),
			emote({ id: '2' })
		];
		const shown = setShowcase({ emotes });
		expect(shown).toEqual([emotes[2]]);
		expect(isMoving(shown)).toBe(false);
		expect(isMoving([emote({ animated: true })])).toBe(true);
	});
});
