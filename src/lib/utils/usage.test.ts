import type { ChannelProvider, ChannelData, Badges, Emotes, Set } from '#lib/types/common.ts';

import {
	withProviderCounts,
	withContentCounts,
	withSetCounts,
	withLateUses,
	badgeKey
} from './usage';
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

		expect(withContentCounts(channel, { b: 0 })).toBe(channel);
		expect(withContentCounts(channel, null)).toBe(channel);
	});

	it('applies a provider’s chat counts across its sets', () => {
		const entry = {
			provider: '7tv',
			bots: [],
			sets: [{ emotes: [emote('x', '7tv')] }, { emotes: [emote('y', '7tv')] }]
		} as unknown as ChannelProvider;

		const counted = withProviderCounts(entry, { y: 2 });
		expect(counted.sets.map((set) => set.emotes[0].uses)).toEqual([0, 2]);
		expect(withProviderCounts(entry, {})).toBe(entry);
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

	it('leaves out providers whose items were all unused when asked to', () => {
		const list = [emote('a', '7tv'), emote('b', 'bttv')];
		const keyOf = (item: Emotes) => `${item.provider}:${item.id}`;

		const counted = withLateUses(
			list,
			{ '7tv': { '7tv:a': 0 }, bttv: { 'bttv:b': 4 } },
			keyOf,
			true
		);
		expect(counted.map((item) => item.uses)).toEqual([undefined, 4]);
	});

	it('counts the emotes of a set', () => {
		const set = { provider: 'bttv', emotes: [emote('a', 'bttv')] } as Set;
		expect(withSetCounts(set, { bttv: { a: 5 } }).emotes[0].uses).toBe(5);
		expect(withSetCounts(set, {})).toBe(set);
	});
});
