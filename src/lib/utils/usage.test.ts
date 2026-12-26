import type { ChannelData, Badges, Emotes } from '#lib/types/common.ts';

import { withContentCounts, withLateUses, badgeKey } from './usage';
import { describe, expect, it } from 'vitest';

const emote = (id: string, provider = 'twitch'): Emotes => ({
	id,
	name: id,
	image: '',
	owner: null,
	provider
});

const group = (...ids: string[]) => ({ emotes: ids.map((id) => emote(id)), badges: [] });

const channel = {
	provider: 'twitch',
	content: {
		follower: group('a'),
		sub: { ...group('b'), title: null },
		subT2: null,
		subT3: null,
		bits: group('c'),
		special: group(),
		campaign: group()
	}
} as unknown as ChannelData;

describe('late usage counts', () => {
	it('counts every channel emote once one was used, and none otherwise', () => {
		const counted = withContentCounts(channel, { b: 3 });
		expect(counted.content.follower.emotes[0].uses).toBe(0);
		expect(counted.content.sub?.emotes[0].uses).toBe(3);
		expect(counted.content.subT2).toBeNull();

		const partial = withContentCounts(channel, { b: 3 }, false);
		expect(partial.content.follower.emotes[0].uses).toBeUndefined();
		expect(partial.content.sub?.emotes[0].uses).toBe(3);
		expect(withContentCounts(channel, { b: 0 })).toBe(channel);
		expect(withContentCounts(channel, null)).toBe(channel);
	});

	it('gives each item of a mixed list its own provider’s counts', () => {
		const badges = [
			{ id: 'bits', version: '1', provider: 'twitch' },
			{ id: 'bits', version: '1', provider: 'kick' }
		] as Badges[];

		const counted = withLateUses(badges, { twitch: { 'bits/1': 9 } }, badgeKey);
		expect(counted.map((badge) => badge.uses)).toEqual([9, undefined]);
		expect(withLateUses(badges, {}, badgeKey)).toBe(badges);
	});
});
