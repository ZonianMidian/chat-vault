import type { Emotes } from '#lib/types/common.ts';

import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { channelUsage, LateUsage, withUses } from './usage';
import { withEmoteDates } from './dates';

vi.mock('../redis', () => ({ getRedis: () => null }));
vi.mock('../logger', () => ({
	log: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}));
vi.mock('#lib/server/logger.ts', () => ({
	log: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}));

const emote = (provider: string, id: string, extra: Partial<Emotes> = {}): Emotes => ({
	id,
	name: id,
	image: '',
	owner: null,
	provider,
	...extra
});

let channel = 0;

beforeEach(() => {
	vi.unstubAllGlobals();
	channel += 1;
});

afterEach(() => {
	vi.unstubAllGlobals();
	vi.useRealTimers();
});

describe('emote dates', () => {
	it('keeps provider dates, then uses the ID, the bundled dates and the remote ones', () => {
		const list = [
			emote('ffz', '1', { createdAt: '2020-01-01T00:00:00.000Z' }),
			emote('bttv', '54fa8f1401e468494b85b537'),
			emote('twitch', '41'),
			emote('twitch', '41_SG'),
			emote('twitch', 'emotesv2_new'),
			emote('kick', 'emotesv2_new')
		];

		const [ffz, bttv, local, modified, remote, kick] = withEmoteDates(list, {
			twitch: {
				'41': '2001-01-01T00:00:00.000Z',
				emotesv2_new: '2025-09-04T13:59:52.383Z'
			}
		});

		expect(ffz).toBe(list[0]);
		expect(bttv.createdAt).toBe('2015-03-07T05:39:32.000Z');
		expect(local.createdAt).toBe('2011-09-02T22:00:00.000Z');
		expect(modified.createdAt).toBe('2011-09-02T22:00:00.000Z');
		expect(remote.createdAt).toBe('2025-09-04T13:59:52.383Z');
		expect(kick.createdAt).toBeUndefined();
	});
});

describe('usage', () => {
	it('adds counts to the matching items only', () => {
		const list = [emote('7tv', 'a'), emote('7tv', 'b')];
		const [a, b] = withUses(list, { a: 5 });

		expect(a.uses).toBe(5);
		expect(b).toBe(list[1]);
		expect(withUses(list, null)).toBe(list);
	});

	it('never rejects and backs off after a failure', async () => {
		const fetch = vi.fn(async () => {
			throw new Error('offline');
		});
		vi.stubGlobal('fetch', fetch);

		const id = String(channel);
		expect(await channelUsage('twitch', id, '7tv')).toBeNull();
		expect(await channelUsage('twitch', id, '7tv')).toBeNull();
		expect(fetch).toHaveBeenCalledTimes(1);
	});

	it('does not wait past the deadline but still stores the counts', async () => {
		let release: (value: Response) => void = () => {};
		vi.stubGlobal(
			'fetch',
			vi.fn(() => new Promise<Response>((resolve) => (release = resolve)))
		);

		const id = String(channel);
		expect(await channelUsage('twitch', id, 'twitch', 10)).toBeNull();

		release(
			new Response(JSON.stringify({ data: [{ emote_id: 'x', count: '7' }] }), {
				headers: { 'Content-Type': 'application/json' }
			})
		);

		await vi.waitFor(async () =>
			expect(await channelUsage('twitch', id, 'twitch', 10)).toEqual({ x: 7 })
		);
	});

	it('hands counts that miss the deadline to the page, trimmed to the items shown', async () => {
		let release: (value: Response) => void = () => {};
		vi.stubGlobal(
			'fetch',
			vi.fn(() => new Promise<Response>((resolve) => (release = resolve)))
		);

		const late = new LateUsage();
		const page = channelUsage('twitch', String(channel), 'twitch', 10, late);
		late.show('twitch', ['x']);
		expect(await page).toBeNull();

		const streamed = late.collect(page);
		const rows = [
			{ emote_id: 'x', count: '7' },
			{ emote_id: 'removed', count: '3' }
		];
		release(
			new Response(JSON.stringify({ data: rows }), {
				headers: { 'Content-Type': 'application/json' }
			})
		);

		expect(await streamed).toEqual({ twitch: { x: 7 } });
	});
});
