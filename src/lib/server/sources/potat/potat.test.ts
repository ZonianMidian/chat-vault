import { getChannelUsage, getBadgeUsage, encodeCursor, MAX_PAGES, PAGE_SIZE } from './index';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('#lib/server/logger.ts', () => ({
	log: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}));

type Reply = { body?: unknown; status?: number } | Error;

/** Answers each request with the reply for its path and query, ignoring the host */
function routes(handler: (url: URL) => Reply) {
	const fetch = vi.fn(async (input: string | URL) => {
		const reply = handler(new URL(input));
		if (reply instanceof Error) throw reply;

		return new Response(JSON.stringify(reply.body ?? null), {
			status: reply.status ?? 200,
			headers: { 'Content-Type': 'application/json' }
		});
	});

	vi.stubGlobal('fetch', fetch);
	return fetch;
}

const row = (id: string, count: number | string) => ({
	emote_id: id,
	emote_name: id,
	emote_alias: '',
	provider: 'STV',
	count: String(count),
	url: ''
});

const page = (rows: unknown[], hasNextPage = false) => ({
	body: { data: rows, pagination: { hasNextPage, cursor: 'x' }, statusCode: 200, errors: [] }
});

const notFound = { status: 404, body: { data: [], errors: [{ message: 'No Emotes Found' }] } };

beforeEach(() => {
	vi.unstubAllGlobals();
});

afterEach(() => {
	vi.unstubAllGlobals();
});

describe('getChannelUsage', () => {
	it('reads every page and sums rows of the same emote', async () => {
		const fullPage = (offset: number) =>
			Array.from({ length: PAGE_SIZE }, (_, i) => row(`e${offset + i}`, 1000 - i));

		const fetch = routes((url) => {
			const after = url.searchParams.get('after');
			if (url.pathname !== '/emotes/stats') return notFound;
			if (!after) return page(fullPage(0), true);
			if (after === encodeCursor(PAGE_SIZE)) return page(fullPage(PAGE_SIZE), true);
			if (after === encodeCursor(2 * PAGE_SIZE)) return page([row('last', 3), row('e0', 2)]);
			return notFound;
		});

		const counts = await getChannelUsage('71092938', 'STV');

		expect(counts.e0).toBe(1002);
		expect(counts[`e${PAGE_SIZE}`]).toBe(1000);
		expect(counts.last).toBe(3);
		expect(Object.keys(counts)).toHaveLength(2 * PAGE_SIZE + 1);

		const first = new URL(fetch.mock.calls[0][0]);
		expect(first.searchParams.get('provider')).toBe('STV');
		expect(first.searchParams.get('limit')).toBe(String(PAGE_SIZE));
	});

	it('stops after the page limit', async () => {
		const fetch = routes(() =>
			page(
				Array.from({ length: PAGE_SIZE }, () => row(String(Math.random()), 1)),
				true
			)
		);

		await getChannelUsage('1', 'BTTV');
		expect(fetch).toHaveBeenCalledTimes(MAX_PAGES);
	});

	it('treats an unknown channel as one without counts', async () => {
		routes(() => notFound);
		expect(await getChannelUsage('1', 'TWITCH')).toEqual({});
	});

	it('skips malformed rows', async () => {
		routes(() =>
			page([
				row('ok', '12'),
				row('bad', 'many'),
				{ emote_id: 5, count: '1' },
				null,
				row('', 1)
			])
		);

		expect(await getChannelUsage('1', 'FFZ')).toEqual({ ok: 12 });
	});

	it('fails on server errors and answers that are not lists', async () => {
		routes(() => ({ status: 500 }));
		await expect(getChannelUsage('1', 'TWITCH')).rejects.toMatchObject({ status: 500 });

		routes(() => ({ body: { data: 'nope' } }));
		await expect(getChannelUsage('1', 'TWITCH')).rejects.toMatchObject({ status: 502 });

		routes(() => new Error('offline'));
		await expect(getChannelUsage('1', 'TWITCH')).rejects.toMatchObject({ status: 503 });
	});
});

describe('getBadgeUsage', () => {
	it('indexes chatters by set and version', async () => {
		routes(() => ({
			body: {
				data: [
					{ badge: 'premium', version: 1, user_count: 21957738 },
					{ badge: 'glhf-pledge', version: '1', user_count: 5 },
					{ badge: 'broken', version: 1 },
					{ version: 1, user_count: 3 }
				]
			}
		}));

		expect(await getBadgeUsage()).toEqual({ 'premium/1': 21957738, 'glhf-pledge/1': 5 });
	});
});
