import {
	recordsCommitMessage,
	type GlobalRecords,
	publishRecords,
	compareRecords,
	inRecordOrder,
	emoteRecord
} from './records';
import { writeFileSync, mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { describe, expect, it, vi } from 'vitest';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';

vi.mock('#lib/server/logger.ts', () => ({
	log: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}));
vi.mock('#lib/server/redis.ts', () => ({ getRedis: () => null }));

const added = '2020-01-01T00:00:00.000Z';
const active = (emoteName: string) => ({ emoteName, addedAt: added, removedAt: null });

const records: GlobalRecords = {
	'1': active('One'),
	'2': active('Two'),
	'3': active('Three'),
	'4': active('Four'),
	'5': { ...active('Five'), removedAt: '2021-01-01T00:00:00.000Z' }
};
const live = (names: Record<string, string>) =>
	Object.entries(names).map(([id, name]) => ({ id, name }));
const all = { '1': 'One', '2': 'Two', '3': 'Three', '4': 'Four' };

const noon = new Date('2026-12-24T12:00:00.000Z');
const later = new Date('2026-12-24T14:00:00.000Z');

describe('compareRecords', () => {
	it('records additions and returns at once', () => {
		const { changes, pending } = compareRecords(
			'emotes',
			live({ ...all, '5': 'Five', '6': 'Six' }),
			records,
			{},
			noon
		);

		expect(pending).toEqual({});
		expect(changes).toEqual({
			'5': {
				...active('Five'),
				history: [
					{ type: 'removed', date: '2021-01-01T00:00:00.000Z' },
					{ type: 'restored', date: noon.toISOString() }
				]
			},
			'6': { emoteName: 'Six', addedAt: noon.toISOString(), removedAt: null }
		});
	});

	it('confirms removals and new names, dated when they were first seen', () => {
		const list = live({ '1': 'Uno', '2': 'Two', '3': 'Three' });
		const first = compareRecords('emotes', list, records, {}, noon);
		expect(first.changes).toEqual({});

		const second = compareRecords('emotes', list, records, first.pending, later);
		expect(second.pending).toEqual({});
		expect(second.changes).toEqual({
			'1': {
				...active('Uno'),
				history: [{ type: 'renamed', date: noon.toISOString(), from: 'One', to: 'Uno' }]
			},
			'4': { ...active('Four'), removedAt: noon.toISOString() }
		});

		expect(compareRecords('emotes', live(all), records, first.pending, later)).toEqual({
			changes: {},
			pending: {}
		});
	});

	it('notices new images and titles of badges', () => {
		const badge = (image: string) => ({
			badgeName: 'Pal',
			addedAt: added,
			removedAt: null,
			image
		});
		const badges = { pal: badge('/old.png'), 'pal~2': badge('/two.png') };
		const list = [
			{ id: 'pal', name: 'Pal', image: '/new.png' },
			{ id: 'pal~2', name: 'Friend', image: '/two.png' }
		];
		const { pending } = compareRecords('badges', list, badges, {}, noon);
		const { changes } = compareRecords('badges', list, badges, pending, later);

		const date = noon.toISOString();
		expect(changes).toEqual({
			pal: {
				...badge('/new.png'),
				history: [{ type: 'redrawn', date, from: '/old.png', to: '/new.png' }]
			},
			'pal~2': {
				...badge('/two.png'),
				badgeName: 'Friend',
				history: [{ type: 'renamed', date, from: 'Pal', to: 'Friend' }]
			}
		});
	});

	it('counts nothing as removed when the list is partial', () => {
		const list = live({ '1': 'One', '7': 'Seven' });
		const { changes, pending } = compareRecords('specials', list, records, {}, noon, true);

		expect(pending).toEqual({});
		expect(changes).toEqual({
			'7': { emoteName: 'Seven', addedAt: noon.toISOString(), removedAt: null }
		});
	});

	it('rejects a list that lost too many emotes', () => {
		expect(() => compareRecords('emotes', live({ '1': 'One' }), records, {}, noon)).toThrow(
			'missing'
		);
	});
});

it('follows the order of the records, with a place for the ones not there yet', async () => {
	const order = (provider: string, ids: string[]) =>
		inRecordOrder(
			'emotes',
			provider,
			ids.map((id) => ({ id, createdAt: null })),
			({ id }) => id
		).then((items) => items.map(({ id }) => id));

	expect(await order('kick', ['new', '37215', 'newer', '28631'])).toEqual([
		'28631',
		'37215',
		'new',
		'newer'
	]);
	expect(await order('bttv', ['b', 'a'])).toEqual(['b', 'a']);

	const badges = [
		{ id: 'SunsetK', createdAt: '2026-11-17T21:52:38.000Z' },
		{ id: 'level~900', createdAt: '2026-12-26T00:00:00.000Z' },
		{ id: 'NewBadge', createdAt: '2026-12-26T00:00:00.000Z' },
		{ id: 'GoldenK', createdAt: '2026-06-29T07:23:13.000Z' },
		{ id: 'level~78', createdAt: '2026-05-25T07:11:46.000Z' }
	];
	const sorted = await inRecordOrder('badges', 'kick', badges, ({ id }) => id);
	expect(sorted.map(({ id }) => id)).toEqual([
		'level~78',
		'level~900',
		'GoldenK',
		'SunsetK',
		'NewBadge'
	]);
});

it('prefers the list where an emote is still available', async () => {
	// Left the global emotes and can be unlocked since, with the same ID
	expect(await emoteRecord('kick', '6550061')).toMatchObject({
		emoteName: 'collectiblesGnomeRave',
		removedAt: null
	});
	expect(await emoteRecord('kick', '37221')).toMatchObject({
		emoteName: 'EZ',
		removedAt: '2026-07-02T13:32:06.000Z'
	});
	expect(await emoteRecord('kick', '1')).toBeNull();
});

it('names the emotes in the title while they fit', () => {
	expect(recordsCommitMessage('emotes', 'Kick', [{ type: 'added', name: 'BANG' }])).toBe(
		'feat(emotes): add new Kick global emote BANG'
	);
	expect(
		recordsCommitMessage('emotes', 'Kick', [
			{ type: 'removed', name: 'A' },
			{ type: 'removed', name: 'B' }
		])
	).toBe('chore(emotes): mark Kick global emotes A and B as removed');
	expect(
		recordsCommitMessage('emotes', 'Kick', [{ type: 'renamed', name: 'B', from: 'A' }])
	).toBe('chore(emotes): rename Kick global emote A to B');
	expect(
		recordsCommitMessage('emotes', 'Kick', [
			{ type: 'added', name: 'A' },
			{ type: 'removed', name: 'B' }
		])
	).toBe(
		'feat(emotes): update Kick global emotes (1 added, 1 removed)\n\n- added: A\n- removed: B'
	);
});

it('tells special emotes apart from the global ones', () => {
	expect(recordsCommitMessage('specials', 'Twitch', [{ type: 'added', name: 'GoalHype' }])).toBe(
		'feat(emotes): add new Twitch special emote GoalHype'
	);
});

it('uses the wording of badges', () => {
	expect(recordsCommitMessage('badges', 'Twitch', [{ type: 'added', name: 'Proto Man' }])).toBe(
		'feat(badges): add new Twitch badge Proto Man'
	);
	expect(recordsCommitMessage('badges', 'Twitch', [{ type: 'redrawn', name: 'Pal' }])).toBe(
		'chore(badges): update the image of Twitch badge Pal'
	);
});

it('publishes only what the repository lacks', async () => {
	const root = mkdtempSync(join(tmpdir(), 'emote-records-'));
	const work = join(root, 'work');
	const origin = join(root, 'origin.git');
	const path = 'src/lib/providers/kick/data/global-emote-dates.json';
	const git = (cwd: string, ...args: string[]) =>
		execFileSync('git', args, { cwd, encoding: 'utf8', stdio: 'pipe' }).trim();

	try {
		git(root, 'init', '--quiet', '--bare', '--initial-branch=main', 'origin.git');
		git(root, 'clone', '--quiet', 'origin.git', 'work');
		for (const [key, value] of [
			['user.name', 'Test'],
			['user.email', 'test@example.com'],
			['commit.gpgsign', 'false'],
			['core.autocrlf', 'false']
		])
			git(work, 'config', key, value);
		mkdirSync(dirname(join(work, path)), { recursive: true });
		writeFileSync(join(work, path), `${JSON.stringify(records, null, '\t')}\n`);
		git(work, 'checkout', '--quiet', '-B', 'main');
		git(work, 'add', '.');
		git(work, 'commit', '--quiet', '-m', 'first');
		git(work, 'push', '--quiet', 'origin', 'main');

		const changes = {
			// Same state as the repository, with another date
			'5': { ...records['5'], removedAt: noon.toISOString() },
			'6': { emoteName: 'Six', addedAt: noon.toISOString(), removedAt: null, source: 'Kick' }
		};
		expect(await publishRecords('emotes', 'kick', 'Kick', changes, work)).toBe(
			'feat(emotes): add new Kick global emote Six'
		);
		expect(JSON.parse(git(origin, 'show', `main:${path}`))).toEqual({
			...records,
			'6': changes['6']
		});
		expect(git(origin, 'show', '--numstat', '--format=', 'main')).toBe(`6\t0\t${path}`);
		expect(await publishRecords('emotes', 'kick', 'Kick', changes, work)).toBeNull();
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
}, 30_000);
