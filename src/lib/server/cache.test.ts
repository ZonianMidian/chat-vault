import { type CachePolicy, revalidate, policies, cached, peek } from './cache';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { log } from './logger';

const redis = vi.hoisted(() => {
	const store = new Map<string, { value: string; expires: number }>();

	const client = {
		get: async (key: string) => {
			const item = store.get(key);
			return item && item.expires > Date.now() ? item.value : null;
		},
		set: async (key: string, value: string, _mode: string, ttl: number) => {
			store.set(key, { value, expires: Date.now() + ttl * 1000 });
			return 'OK';
		}
	};

	return { store, client, state: 'up' as 'down' | 'failing' | 'up' };
});

vi.mock('./redis', () => ({
	getRedis: () => {
		if (redis.state === 'down') return null;
		if (redis.state === 'up') return redis.client;

		const fail = async () => {
			throw new Error('connection lost');
		};
		return { get: fail, set: fail };
	}
}));
vi.mock('./logger', () => ({
	log: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}));

const START = 1_000_000;
const policy: CachePolicy = { ttl: 60, retention: 600, timeout: 20 };

let id = 0;
let key: string;

/** Past the fresh TTL and the 15 s local copy, so reads go back to Redis */
const goStale = () => vi.setSystemTime(START + 61_000);

const failing = () =>
	vi.fn(async (): Promise<string> => {
		throw new Error('upstream down');
	});

beforeEach(() => {
	vi.useFakeTimers({ now: START, toFake: ['Date'] });
	redis.state = 'up';
	key = `test:${++id}`;
});

afterEach(() => {
	vi.useRealTimers();
});

describe('cached', () => {
	it('serves a fresh value without asking upstream', async () => {
		const fetcher = vi.fn(async () => 'value');

		expect(await cached(key, policy, fetcher)).toBe('value');
		vi.setSystemTime(START + 59_000);
		expect(await cached(key, policy, fetcher)).toBe('value');
		expect(fetcher).toHaveBeenCalledTimes(1);
	});

	it('keeps the value in Redis for the whole retention, not just the fresh TTL', async () => {
		await cached(key, policy, async () => 'value');

		expect(redis.store.get(key)?.expires).toBe(START + policy.retention * 1000);
	});

	it('replaces a stale value when upstream answers in time', async () => {
		await cached(key, policy, async () => 'old');
		goStale();

		expect(await cached(key, policy, async () => 'new')).toBe('new');
		expect(await peek(key)).toBe('new');
	});

	it('serves the stale value when upstream fails, then retries in the background', async () => {
		await cached(key, policy, async () => 'old');
		goStale();

		const fetcher = failing();
		expect(await cached(key, policy, fetcher)).toBe('old');
		expect(await cached(key, policy, fetcher)).toBe('old');
		expect(fetcher).toHaveBeenCalledTimes(1);

		vi.setSystemTime(START + 92_000);
		const recovered = vi.fn(async () => 'new');
		expect(await cached(key, policy, recovered)).toBe('old');
		await vi.waitFor(async () => expect(await peek(key)).toBe('new'));
		expect(recovered).toHaveBeenCalledTimes(1);
	});

	it('waits for upstream again once the outage window is over', async () => {
		await cached(key, policy, async () => 'old');
		goStale();
		await cached(key, policy, failing());

		vi.setSystemTime(START + 61_000 + 5 * 60_000);
		expect(await cached(key, policy, async () => 'new')).toBe('new');
	});

	it('serves the stale value when upstream is slow and stores the late answer', async () => {
		await cached(key, policy, async () => 'old');
		goStale();

		let finish: (value: string) => void = () => {};
		const slow = vi.fn(() => new Promise<string>((resolve) => (finish = resolve)));

		expect(await cached(key, policy, slow)).toBe('old');
		expect(await cached(key, policy, slow)).toBe('old');
		finish('new');

		await vi.waitFor(async () => expect(await peek(key)).toBe('new'));
		expect(await cached(key, policy, failing())).toBe('new');
		expect(slow).toHaveBeenCalledTimes(1);
	});

	it('passes errors through and stores nothing when there is no stale value', async () => {
		await expect(cached(key, policy, failing())).rejects.toThrow('upstream down');

		expect(await peek(key)).toBeNull();
		expect(redis.store.has(key)).toBe(false);
		expect(await cached(key, policy, async () => 'recovered')).toBe('recovered');
	});

	it('sends one upstream request per key at a time', async () => {
		const fetcher = vi.fn(async () => ['value']);

		const results = await Promise.all([
			cached(key, policy, fetcher),
			cached(key, policy, fetcher)
		]);
		expect(results).toEqual([['value'], ['value']]);

		goStale();
		await Promise.all([cached(key, policy, fetcher), cached(key, policy, fetcher)]);
		expect(fetcher).toHaveBeenCalledTimes(2);
	});

	it('keeps optional extras misses quiet without hiding unexpected empty results', async () => {
		await cached(key, policies.extras, async () => null);
		expect(await peek(key)).toBeNull();
		expect(log.warn).not.toHaveBeenCalledWith('Cache', expect.stringContaining(key));
		await cached(key, policies.entity, async () => null);
		expect(log.warn).toHaveBeenCalledWith('Cache', expect.stringContaining(key));
	});

	it('only stores empty values when the policy allows it', async () => {
		await cached(key, policies.entity, async () => []);
		expect(await peek(key)).toBeNull();

		await cached(key, policies.list, async () => []);
		expect(await peek(key)).toEqual([]);
	});

	it.each(['down', 'failing'] as const)('works when Redis is %s', async (state) => {
		redis.state = state;
		const fetcher = vi.fn(async () => 'value');

		expect(await cached(key, policy, fetcher)).toBe('value');
		expect(await cached(key, policy, fetcher)).toBe('value');
		expect(fetcher).toHaveBeenCalledTimes(1);

		goStale();
		expect(await cached(key, policy, failing())).toBe('value');
	});
});

describe('revalidate', () => {
	const HOUR = 60 * 60 * 1000;
	// A TTL longer than the max age: only `revalidate` fetches it again
	const long: CachePolicy = { ttl: 24 * 60 * 60, retention: 7 * 24 * 60 * 60 };

	it('leaves a value younger than the max age alone', async () => {
		await cached(key, long, async () => 'old');
		const fetcher = vi.fn(async () => 'new');

		vi.setSystemTime(START + HOUR - 1);
		expect(await revalidate(key, long, fetcher, { maxAge: HOUR })).toBe('fresh');
		expect(fetcher).not.toHaveBeenCalled();
	});

	it('refetches an aged value even inside its TTL and stores it', async () => {
		await cached(key, long, async () => 'old');

		vi.setSystemTime(START + HOUR);
		expect(await revalidate(key, long, async () => 'new', { maxAge: HOUR })).toBe('refreshed');
		expect(await cached(key, long, failing())).toBe('new');
	});

	it('fetches a missing key only when asked to', async () => {
		const fetcher = vi.fn(async () => 'value');

		expect(await revalidate(key, long, fetcher, { maxAge: HOUR, fetchMissing: false })).toBe(
			'skipped'
		);
		expect(fetcher).not.toHaveBeenCalled();

		expect(await revalidate(key, long, fetcher, { maxAge: HOUR })).toBe('refreshed');
		expect(await peek(key)).toBe('value');
	});

	it('reports failures without throwing and keeps the stale value', async () => {
		await cached(key, long, async () => 'old');
		vi.setSystemTime(START + HOUR);

		expect(await revalidate(key, long, failing(), { maxAge: HOUR })).toBe('failed');
		expect(await peek(key)).toBe('old');
	});

	it('skips a key inside its outage window', async () => {
		await cached(key, policy, async () => 'old');
		goStale();
		await cached(key, policy, failing());

		const fetcher = vi.fn(async () => 'new');
		expect(await revalidate(key, policy, fetcher, { maxAge: 1000 })).toBe('down');
		expect(fetcher).not.toHaveBeenCalled();

		vi.setSystemTime(START + 61_000 + 5 * 60 * 1000);
		expect(await revalidate(key, policy, fetcher, { maxAge: 1000 })).toBe('refreshed');
	});
});
