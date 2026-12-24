import type { Extras, Badge, Emote, Paint, User } from '#lib/types/common.ts';

import { formatCount, badgeFacts, emoteFacts, paintFacts, writeFacts } from './facts';
import { describe, expect, it } from 'vitest';

const user = (username: string): User => ({ username, platform: 'twitch', source: '' });

const emote = {
	id: '1',
	name: 'Wave',
	provider: '7tv',
	owner: user('Ada'),
	artist: null,
	channels: { total: 12345, list: [] },
	createdAt: new Date('2024-03-05T23:30:00Z'),
	type: null,
	approved: true,
	animated: true,
	global: false,
	deleted: false
} as unknown as Emote;

describe('facts of the link previews', () => {
	it('writes them in order and without words', () => {
		const extras = { artist: user('Bob'), createdAt: null, deletedAt: null } as Extras;
		expect(writeFacts(emoteFacts({ ...emote, approved: false }, extras))).toBe(
			'🎞️ · 🚫 · 👤 Ada · 🎨 Bob\n📅 2024-03-05 · 👥 12\u00a0345'
		);
		expect(formatCount(1234567)).toBe('1\u00a0234\u00a0567');
		expect(formatCount(999)).toBe('999');
	});

	it('leaves out the accounts of the providers', () => {
		const paint = { provider: '7tv', owner: user('7TVapp'), global: true } as Paint;
		expect(writeFacts(paintFacts(paint))).toBe('🌍');
		const badge = { provider: 'twitch', owner: user('Twitch'), global: true } as Badge;
		expect(writeFacts(badgeFacts(badge))).toBe('🌍');
		const fan = { provider: 'twitch', owner: user('TwitchFan'), global: false } as Badge;
		expect(writeFacts(badgeFacts(fan))).toBe('👤 TwitchFan');
	});
});
