import {
	getBTTVPaintUserIds,
	getBTTVPaintOwners,
	getBTTVProBadges
} from '#lib/server/sources/lilb/index.ts';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('#lib/server/redis.ts', () => ({ getRedis: () => null }));
vi.mock('#lib/server/logger.ts', () => ({
	log: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}));

afterEach(() => vi.unstubAllGlobals());

const users = Array.from({ length: 50 }, (_, i) => String(i + 1));

function reply(body: (url: URL) => unknown) {
	const fetch = vi.fn(async (input: string | URL) => Response.json(body(new URL(input))));
	vi.stubGlobal('fetch', fetch);
	return fetch;
}

describe('LilB', () => {
	it.each([
		['paged', true],
		['whole', false]
	])('reads one window from a %s list of users', async (id, paged) => {
		const fetch = reply(({ searchParams }) => {
			const offset = Number(searchParams.get('offset'));
			const end = offset + Number(searchParams.get('limit'));
			return { ownerCount: 50, users: paged ? users.slice(offset, end) : users };
		});

		expect(await getBTTVPaintUserIds(id, 0, 36)).toEqual({
			total: 50,
			entries: 36,
			ids: users.slice(0, 36)
		});
		expect(await getBTTVPaintUserIds(id, 36, 36)).toEqual({
			total: 50,
			entries: 14,
			ids: users.slice(36)
		});
		expect(String(fetch.mock.calls[1][0])).toBe(
			`https://api.lilb.dev/bttv/paint/${id}?limit=36&offset=36`
		);
	});

	it('lists the Pro badges by tier and counts the paints with one request', async () => {
		const fetch = reply(() => ({
			badges: [
				{ id: 'b', count: 1, tier: 2 },
				{ id: 'a', count: 5, tier: 1 },
				{ id: '../c', count: 1, tier: 3 },
				{ id: 'd', count: 1 }
			],
			paints: [{ id: 'flare', count: 86 }, { id: 'broken' }]
		}));

		const [badges, paints] = await Promise.all([getBTTVProBadges(), getBTTVPaintOwners()]);
		expect(badges.map(({ id, count }) => [id, count])).toEqual([
			['a', 5],
			['b', 1]
		]);
		expect(paints).toEqual({ flare: 86 });
		expect(fetch).toHaveBeenCalledTimes(1);
	});
});
