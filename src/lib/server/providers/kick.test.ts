import type { Badges } from '#lib/types/common.ts';

import { badgeCommitMessage, publishKickBadges } from '#lib/providers/kick/publishBadges.server.ts';
import { getKickGlobalBadges, getKickBadge } from '#lib/providers/kick/badges.server.ts';
import { writeFileSync, readFileSync, mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { kickBadgeFiles } from '#lib/providers/kick/globalBadges.server.ts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createTranslator } from '#lib/server/i18n.ts';
import { execFileSync } from 'node:child_process';
import { storeAll } from '#lib/server/cache.ts';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

vi.mock('#lib/server/logger.ts', () => ({
	log: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}));
vi.mock('#lib/server/redis.ts', () => ({ getRedis: () => null }));

const cdn = 'https://ext.cdn.kick.com/chat/badges';
const uuid = '8c1abb5b-c712-4777-8aa7-ccfe2ae40163';

afterEach(() => vi.unstubAllGlobals());

describe('Kick global badges', () => {
	const i18n = createTranslator('en');
	const find = (badges: Badges[], id: string, version = '1') =>
		badges.find((badge) => badge.id === id && badge.version === version);

	const global = (name: string, image_url: string, level?: number) => ({
		name,
		badge_type: 'global',
		image_url,
		...(level && { metadata: { level } })
	});

	/** Answers by URL, the sources run at the same time */
	function upstream(routes: [RegExp, unknown][]) {
		const fetch = vi.fn(async (input: string | URL) => {
			const body = routes.find(([route]) => route.test(String(input)))?.[1];
			if (body === undefined) return new Response(null, { status: 429 });
			if (typeof body === 'string') return new Response(body);
			return Response.json(body, {
				headers: { 'last-modified': 'Wed, 23 Dec 2026 10:00:00 GMT' }
			});
		});
		vi.stubGlobal('fetch', fetch);
		return fetch;
	}

	// Runs first: nothing is stored yet, and a failure must not be
	it('uses the bundled badges when every source fails', async () => {
		upstream([]);
		const badges = await getKickGlobalBadges(i18n);

		expect(find(badges, 'Flyby')?.image).toMatch(/\/Flyby_[\w-]+\.png\?width=144$/);
		expect(find(badges, 'level', '78')).toBeDefined();
		expect(find(badges, 'level', '99')?.image).toBe('/images/badge/kick/level~99.svg');
		expect(find(badges, 'level')).toBeDefined();
		expect(find(badges, 'kicks_gifter', '250000')).toMatchObject({
			title: 'Kicks Gifter 250,000',
			label: 'Kicks Gifter',
			value: '250,000'
		});
		expect(find(badges, 'global_admin')).toBeUndefined();
		expect(find(badges, 'moderator')?.image).toBe('/images/badge/kick/moderator.svg');
	});

	it('merges the badges of chats, drops, profiles and the third-party list', async () => {
		const live = (id: number, slug: string) => ({
			data: { livestreams: [{ channel: { id, slug } }] }
		});
		const history = (...badges_v2: unknown[]) => ({
			data: { messages: [{ sender: { identity: { badges_v2 } } }] }
		});
		const fetch = upstream([
			[/livestreams\?.*category_id=7$/, live(2, 'two')],
			[/livestreams\?/, live(1, 'one')],
			[
				/drops\/campaigns/,
				{
					data: [
						{
							status: 'active',
							category: { id: 7 },
							rewards: [{ in_app_reward_type: 'badge' }]
						},
						{
							status: 'expired',
							category: { id: 8 },
							rewards: [{ in_app_reward_type: 'badge' }]
						}
					]
				}
			],
			[
				/chat\/1\/history/,
				history(
					global('SunsetWheel_vip', `${cdn}/SunsetWheel_vip_1.png`),
					global('moderator', `${cdn}/moderator_1.png`),
					global('Foreign', 'https://example.com/badge.png'),
					global('../channel', `${cdn}/path.png`),
					global('__proto__', `${cdn}/proto.png`),
					{ ...global('kicks_gifter', `${cdn}/gifter.png`), badge_type: 'channel' }
				)
			],
			[/chat\/2\/history/, history(global('DropBadge', `${cdn}/DropBadge_1.png`))],
			[/channels\/one\/users\/one/, { badges_v2: [global('level', `${cdn}/79_1.png`, 79)] }],
			[
				/combinedchat\.com/,
				`<img src="${cdn}/Listed_one_${uuid}.png"><img src="${cdn}/80_${uuid}.png">
				<img src="${cdn}/Flyby_${uuid}.png"><img src="${cdn}/Gone_${uuid}.png">`
			],
			[/badges\/(?!Gone)/, {}]
		]);
		const badges = await getKickGlobalBadges(i18n);

		expect(find(badges, 'SunsetWheel_vip')).toMatchObject({
			title: 'Sunset Wheel Vip',
			image: `${cdn}/SunsetWheel_vip_1.png?width=144`,
			createdAt: '2026-12-23T10:00:00.000Z'
		});
		expect(find(badges, 'DropBadge')).toBeDefined();
		expect(find(badges, 'level', '79')).toBeDefined();
		expect(find(badges, 'level', '80')).toMatchObject({
			image: `${cdn}/80_${uuid}.png?width=144`,
			createdAt: '2026-12-23T10:00:00.000Z'
		});
		expect(find(badges, 'level', '81')?.image).toBe('/images/badge/kick/level~81.svg');
		expect(find(badges, 'Listed_one')).toBeDefined();
		expect(find(badges, 'moderator')?.image).toBe('/images/badge/kick/moderator.svg');
		expect(find(badges, 'Flyby')?.image).not.toContain(uuid);
		expect(find(badges, 'kicks_gifter')?.image).not.toContain('gifter.png');
		for (const id of ['Foreign', '../channel', '__proto__', 'Gone'])
			expect(find(badges, id)).toBeUndefined();

		const requests = fetch.mock.calls.length;
		expect(await getKickGlobalBadges(i18n)).toEqual(badges);
		expect(fetch).toHaveBeenCalledTimes(requests);

		const flyby = await getKickBadge('Flyby/1', { i18n, globals: badges });
		const gifter = await getKickBadge('kicks_gifter/250000', { i18n, globals: badges });
		expect(gifter.name).toBe('Kicks Gifter 250,000');
		expect(gifter.related.total).toBe(16);

		expect(flyby.images.map((url) => new URL(url).search)).toEqual([
			'?width=36',
			'?width=72',
			'?width=144'
		]);
	});

	it('lists level 1 once, even if it was stored without its version', async () => {
		const image = `${cdn}/1_${uuid}.png`;
		vi.useFakeTimers({ toFake: ['Date'], now: Date.now() - 24 * 60 * 60 * 1000 });
		await storeAll(new Map([['source:kick:badges', { level: { image } }]]), 60);
		vi.useRealTimers();

		upstream([
			[/livestreams\?/, { data: { livestreams: [{ channel: { id: 1, slug: 'one' } }] } }],
			[/channels\/one\/users\/one/, { badges_v2: [global('level', image, 1)] }],
			[/badges\//, {}]
		]);
		const files = await kickBadgeFiles();

		expect(files).not.toHaveProperty('level');
		expect(files['level~1'].image).toBe(image);
	});
});

describe('publishKickBadges', () => {
	it('names the badges in the title while they fit', () => {
		expect(badgeCommitMessage(['SunsetK'])).toBe('feat(badges): add new Kick badge Sunset K');
		expect(badgeCommitMessage(['Ghost', 'level~79'])).toBe(
			'feat(badges): add new Kick badges Ghost and Level 79'
		);
		expect(
			badgeCommitMessage(['level~79', 'level~80', 'level~81', 'level~82', 'level~83'])
		).toBe(
			'feat(badges): add 5 new Kick badges\n\n- Level 79\n- Level 80\n- Level 81\n- Level 82\n- Level 83'
		);
	});

	it('pushes only the records and leaves the checkout alone', async () => {
		const root = mkdtempSync(join(tmpdir(), 'kick-badges-'));
		const work = join(root, 'work');
		const git = (cwd: string, ...args: string[]) =>
			execFileSync('git', args, { cwd, encoding: 'utf8', stdio: 'pipe' }).trim();
		const data = 'src/lib/providers/kick/data';
		const file = `${data}/global-badge-dates.json`;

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

			mkdirSync(join(work, data), { recursive: true });
			writeFileSync(join(work, file), readFileSync(file, 'utf8').replaceAll('\r\n', '\n'));
			writeFileSync(join(work, 'notes.txt'), 'one');
			git(work, 'checkout', '--quiet', '-B', 'main');
			git(work, 'add', '.');
			git(work, 'commit', '--quiet', '-m', 'first');
			git(work, 'push', '--quiet', 'origin', 'main');

			writeFileSync(join(work, 'notes.txt'), 'unpushed');
			git(work, 'commit', '--quiet', '-am', 'unpushed');
			writeFileSync(join(work, 'notes.txt'), 'staged');
			git(work, 'add', 'notes.txt');
			const before = [git(work, 'rev-parse', 'HEAD'), git(work, 'status', '--short')];

			const found = {
				NewBadge: { image: `${cdn}/NewBadge_1.png`, createdAt: '2026-12-23T10:00:00.000Z' },
				Flyby: { image: `${cdn}/other.png` }
			};
			expect(await publishKickBadges(found, work)).toBe(
				'feat(badges): add new Kick badge New Badge'
			);

			expect([git(work, 'rev-parse', 'HEAD'), git(work, 'status', '--short')]).toEqual(
				before
			);
			const origin = join(root, 'origin.git');
			expect(git(origin, 'log', '--format=%s', 'main')).toBe(
				'feat(badges): add new Kick badge New Badge\nfirst'
			);
			expect(git(origin, 'show', '--numstat', '--format=', 'main')).toBe(`7\t0\t${file}`);
			expect(JSON.parse(git(origin, 'show', `main:${file}`)).NewBadge).toEqual({
				badgeName: null,
				addedAt: '2026-12-23T10:00:00.000Z',
				removedAt: null,
				image: `${cdn}/NewBadge_1.png`,
				source: 'Kick'
			});

			expect(await publishKickBadges(found, work)).toBeNull();
			expect(git(origin, 'rev-list', '--count', 'main')).toBe('2');

			// A level the repository only has a drawing of
			const level = { image: `${cdn}/80_1.png`, createdAt: '2026-12-24T10:00:00.000Z' };
			expect(await publishKickBadges({ 'level~80': level }, work)).toBe(
				'feat(badges): add new Kick badge Level 80'
			);
			const published = JSON.parse(git(origin, 'show', `main:${file}`));
			expect(published['level~80']).toMatchObject({
				image: level.image,
				addedAt: level.createdAt
			});
			expect(await publishKickBadges({ 'level~80': level }, work)).toBeNull();
		} finally {
			rmSync(root, { recursive: true, force: true });
		}
	}, 30_000);
});
