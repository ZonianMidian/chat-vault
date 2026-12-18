import type { Badges, Emotes } from '#lib/types/common.ts';

import { withoutChannelCount, channelUsage, LateUsage, countsFor, withUses } from './usage';
import { withBadgeDates, withEmoteDates, globalDates, idDate } from './dates';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { fetchStreamDatabaseDates } from '../sources/streamdatabase';

vi.mock('../redis', () => ({ getRedis: () => null }));
vi.mock('../logger', () => ({
	log: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}));
vi.mock('#lib/server/logger.ts', () => ({
	log: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}));

function reply(body: unknown, status = 200) {
	return vi.fn(
		async () =>
			new Response(JSON.stringify(body), {
				status,
				headers: { 'Content-Type': 'application/json' }
			})
	);
}

const emote = (provider: string, id: string, extra: Partial<Emotes> = {}): Emotes => ({
	id,
	name: id,
	image: '',
	owner: null,
	provider,
	...extra
});

const badge = (provider: string, id: string, version = '1'): Badges => ({
	id,
	title: id,
	version,
	description: null,
	image: '',
	provider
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
	it('reads the upload time from 7TV and BetterTTV IDs', () => {
		expect(idDate('7tv', '01FHPDFPMG000DWASEV07BSCYM')).toBe('2021-10-11T00:54:18.000Z');
		expect(idDate('bttv', '54fa8f1401e468494b85b537')).toBe('2015-03-07T05:39:32.000Z');
		expect(idDate('ffz', '123')).toBeNull();
		expect(idDate('7tv', 'not-an-id')).toBeNull();
	});

	it('keeps provider dates, then uses the ID, the bundled dates and the remote ones', () => {
		const list = [
			emote('ffz', '1', { createdAt: '2020-01-01T00:00:00.000Z' }),
			emote('bttv', '54fa8f1401e468494b85b537'),
			emote('twitch', '39'),
			emote('twitch', '39_SG'),
			emote('twitch', 'emotesv2_new'),
			emote('kick', 'emotesv2_new')
		];

		const [ffz, bttv, local, modified, remote, kick] = withEmoteDates(list, {
			twitch: {
				'39': '2001-01-01T00:00:00.000Z',
				emotesv2_new: '2025-09-04T13:59:52.383Z'
			}
		});

		expect(ffz).toBe(list[0]);
		expect(bttv.createdAt).toBe('2015-03-07T05:39:32.000Z');
		expect(local.createdAt).toBe('2012-12-19T23:00:00.000Z');
		expect(modified.createdAt).toBe('2012-12-19T23:00:00.000Z');
		expect(remote.createdAt).toBe('2025-09-04T13:59:52.383Z');
		expect(kick.createdAt).toBeUndefined();
	});

	it('returns the same list when nothing changes', () => {
		const list = [emote('ffz', '1'), emote('kick', '2')];
		expect(withEmoteDates(list)).toBe(list);
	});
});

describe('badge dates', () => {
	it('uses the bundled dates and then the remote ones by set and version', () => {
		const [flyby, arcane, other] = withBadgeDates(
			[
				badge('kick', 'Flyby'),
				badge('twitch', 'arcane-season-2-premiere'),
				badge('twitch', 'arcane-season-2-premiere', '2')
			],
			{ twitch: { 'arcane-season-2-premiere/1': '2024-11-07T21:36:20.704Z' } }
		);

		expect(flyby.createdAt).toBe('2026-07-01T00:21:44.000Z');
		expect(arcane.createdAt).toBe('2024-11-07T21:36:20.704Z');
		expect(other.createdAt).toBeUndefined();
	});
});

describe('StreamDatabase lists', () => {
	it('indexes the added date of every record', async () => {
		vi.stubGlobal(
			'fetch',
			reply({
				data: [
					{
						_id: 'a',
						current: { id: '25' },
						history: [{ type: 'added', timestamp: '2025-01-23T13:44:03.620Z' }]
					},
					{
						_id: 'b',
						current: { id: '1' },
						history: [{ type: 'added', timestamp: null }]
					},
					{
						_id: 'c',
						current: { id: '2' },
						history: [{ type: 'added', timestamp: 'never' }]
					},
					{
						_id: 'd',
						current: {},
						history: [{ type: 'added', timestamp: '2025-01-01' }]
					},
					null
				]
			})
		);

		expect(await fetchStreamDatabaseDates('global-emotes')).toEqual({
			'25': '2025-01-23T13:44:03.620Z'
		});
	});

	it('keys badges by set and version', async () => {
		vi.stubGlobal(
			'fetch',
			reply({
				data: [
					{
						_id: 'a',
						current: { set_id: 'premium', version: { id: '1' } },
						history: [{ type: 'added', timestamp: '2016-09-30T00:00:00.000Z' }]
					}
				]
			})
		);

		expect(await fetchStreamDatabaseDates('global-badges')).toEqual({
			'premium/1': '2016-09-30T00:00:00.000Z'
		});
	});

	it('rejects answers that are not lists and is optional for pages', async () => {
		vi.stubGlobal('fetch', reply({ data: { nope: true } }));
		await expect(fetchStreamDatabaseDates('global-emotes')).rejects.toMatchObject({
			status: 502
		});

		vi.stubGlobal('fetch', reply({ error: 'down' }, 500));
		expect(await globalDates('globalBadges', ['twitch', 'kick'])).toEqual({ twitch: null });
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

	it('counts unseen emotes of a counted channel as 0, but adds nothing without counts', () => {
		const list = [emote('twitch', 'a'), emote('twitch', 'b')];
		const [a, b] = withUses(list, { a: 5 }, undefined, true);

		expect(a.uses).toBe(5);
		expect(b.uses).toBe(0);
		expect(withUses(list, null, undefined, true)).toBe(list);
	});

	it('keeps the counts only when one of the emotes was used', () => {
		expect(countsFor(['a', 'b'], { a: 0, c: 4 })).toBeNull();
		expect(countsFor(['a', 'b'], null)).toBeNull();
		expect(countsFor(['a', 'b'], { b: 2 })).toEqual({ b: 2 });
	});

	it('drops the channel count without touching emotes that have none', () => {
		const counted = { ...emote('ffz', 'a'), channelCount: 3 };
		const plain = emote('ffz', 'b');

		expect(withoutChannelCount(counted)).not.toHaveProperty('channelCount');
		expect(withoutChannelCount(plain)).toBe(plain);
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

	it('only asks about platforms and providers that have usage hooks', async () => {
		const fetch = vi.fn();
		vi.stubGlobal('fetch', fetch);

		expect(await channelUsage('youtube', 'UCabc', '7tv')).toBeNull();
		expect(await channelUsage('twitch', '12826', 'twitch')).toBeNull();
		expect(await channelUsage('twitch', '1', 'kick')).toBeNull();
		expect(fetch).not.toHaveBeenCalled();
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

	it('streams nothing when the counts arrive in time or fail late', async () => {
		vi.stubGlobal('fetch', reply({ data: [{ emote_id: 'x', count: 1 }] }));
		const quick = new LateUsage();
		expect(await channelUsage('twitch', String(channel), 'twitch', 1000, quick)).toEqual({
			x: 1
		});
		expect(await quick.collect()).toEqual({});

		let fail: (err: Error) => void = () => {};
		vi.stubGlobal(
			'fetch',
			vi.fn(() => new Promise<Response>((_, reject) => (fail = reject)))
		);
		const slow = new LateUsage();
		const page = channelUsage('twitch', `${channel}-slow`, 'twitch', 10, slow);
		await page;

		const streamed = slow.collect(page, Promise.reject(new Error('page failed')));
		fail(new Error('offline'));
		expect(await streamed).toEqual({});
	});
});
