import type { Emote } from '#lib/types/common.ts';

import { MIN_EMOTE_CHANNELS, isEmoteIndexable } from '#lib/indexing.ts';
import { describe, expect, it } from 'vitest';

const emote = (changes: Partial<Emote>): Emote =>
	({
		id: '25',
		provider: 'bttv',
		global: false,
		approved: true,
		public: true,
		deleted: false,
		channels: { total: MIN_EMOTE_CHANNELS, list: [] },
		...changes
	}) as Emote;

const channels = (total: number, failed?: true) => ({ total, list: [], failed });

describe('emotes', () => {
	it('needs channels that use it', () => {
		expect(isEmoteIndexable(emote({}))).toBe(true);
		expect(isEmoteIndexable(emote({ channels: channels(MIN_EMOTE_CHANNELS - 1) }))).toBe(false);
	});

	it('does not drop an emote because its channels could not be counted', () => {
		expect(isEmoteIndexable(emote({ channels: channels(0, true) }))).toBe(true);
		expect(isEmoteIndexable(emote({ provider: 'twitch', channels: channels(0) }))).toBe(true);
	});

	it('leaves out private, deleted and unapproved ones', () => {
		expect(isEmoteIndexable(emote({ public: false }))).toBe(false);
		expect(isEmoteIndexable(emote({ deleted: true }))).toBe(false);
		expect(isEmoteIndexable(emote({ approved: false }))).toBe(false);
	});
});
