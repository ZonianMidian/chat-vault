import { isPresent } from '#lib/utils/index.ts';
import { getRedis } from './redis';
import { config } from './config';
import { log } from './logger';

const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export interface CachePolicy {
	/** Seconds a value is served without asking upstream */
	ttl: number;
	/** Seconds the last good value is kept for when upstream fails or is slow */
	retention: number;
	/** Store empty results too, otherwise they are returned but not stored */
	allowEmpty?: boolean;
	/** A missing optional record is expected but must not be cached. */
	quietNull?: boolean;
	/** ms to wait for upstream before serving the stale value. Default `STALE_TIMEOUT` */
	timeout?: number;
}

export const policies = {
	globals: { ttl: config.cache.staleAfter, retention: 7 * DAY },
	specials: { ttl: 6 * HOUR, retention: 7 * DAY, allowEmpty: true },
	origins: { ttl: 2 * config.cache.staleAfter, retention: 7 * DAY },
	entity: { ttl: config.cache.staleAfter, retention: 3 * DAY },
	live: { ttl: MINUTE, retention: DAY, allowEmpty: true },
	list: { ttl: config.cache.staleAfter, retention: DAY, allowEmpty: true },
	extras: { ttl: 2 * config.cache.staleAfter, retention: 3 * DAY, quietNull: true },
	// Ranked weekly upstream; searches wait at most `USAGE_DEADLINE` for it, so stale wins sooner
	trending: { ttl: DAY, retention: 3 * DAY, allowEmpty: true, timeout: 1000 },
	static: { ttl: 6 * HOUR, retention: 7 * DAY, allowEmpty: true },
	// Pages wait under a second for dates and counts, so a stale copy must win before that
	dates: { ttl: 6 * HOUR, retention: 7 * DAY, allowEmpty: true, timeout: 500 },
	usage: { ttl: 6 * HOUR, retention: 3 * DAY, allowEmpty: true, timeout: 500 },
	// Image URLs are immutable
	files: { ttl: 7 * DAY, retention: 30 * DAY }
} satisfies Record<string, CachePolicy>;

/** ms a stale value waits for upstream before it is served instead */
export const STALE_TIMEOUT = 4000;
/**
 * ms a key whose upstream failed or timed out counts as down: its stale value is served at once
 * and upstream is retried in the background, at most every `RETRY_DELAY`
 */
const OUTAGE_WINDOW = 5 * 60 * 1000;
const RETRY_DELAY = 30 * 1000;
/** With Redis, trust the local copy only this long so instances stay in sync */
const MEMORY_TTL = 15 * 1000;
/** Size of the in-process LRU */
const MEMORY_LIMIT = 1000;

interface Entry<T> {
	v: T;
	t: number;
}

const memory = new Map<string, { entry: Entry<unknown>; seen: number }>();
const inflight = new Map<string, Promise<unknown>>();
const failedAt = new Map<string, number>();

function remember(key: string, entry: Entry<unknown>): void {
	memory.delete(key);
	memory.set(key, { entry, seen: Date.now() });

	if (memory.size > MEMORY_LIMIT) {
		const oldest = memory.keys().next();
		if (!oldest.done) {
			memory.delete(oldest.value);
			failedAt.delete(oldest.value);
		}
	}
}

async function read<T>(key: string): Promise<Entry<T> | null> {
	const redis = getRedis();
	const local = memory.get(key);

	if (local && (!redis || Date.now() - local.seen < MEMORY_TTL)) {
		return local.entry as Entry<T>;
	}

	if (!redis) return null;

	try {
		const raw = await redis.get(key);
		if (!raw) {
			memory.delete(key);
			return null;
		}

		const entry = JSON.parse(raw) as Entry<T> & { e?: unknown };

		if (!entry || entry.e || !Number.isFinite(entry.t) || entry.v == null) {
			memory.delete(key);
			return null;
		}

		remember(key, entry);
		return entry;
	} catch (err) {
		log.warn('Cache', `Could not read "${key}"`, err);
		return (local?.entry as Entry<T>) ?? null;
	}
}

async function write<T>(key: string, entry: Entry<T>, ttl: number): Promise<void> {
	remember(key, entry);

	try {
		await getRedis()?.set(key, JSON.stringify(entry), 'EX', ttl);
	} catch (err) {
		log.warn('Cache', `Could not store "${key}"`, err);
	}
}

/** One upstream request per key at a time, it stores its result even if every caller gave up */
function refresh<T>(key: string, policy: CachePolicy, fetcher: () => Promise<T>): Promise<T> {
	const pending = inflight.get(key);
	if (pending) return pending as Promise<T>;

	const task = (async () => {
		const started = Date.now();

		try {
			const value = await fetcher();

			if (value != null && (policy.allowEmpty || isPresent(value))) {
				await write(key, { v: value, t: Date.now() }, policy.retention);
			} else if (value !== null || !policy.quietNull) {
				log.warn('Cache', `"${key}" came back empty and was not stored`);
			}

			failedAt.delete(key);
			log.debug('Cache', `Fetched "${key}" in ${Date.now() - started}ms`);

			return value;
		} catch (err) {
			failedAt.set(key, Date.now());
			throw err;
		}
	})().finally(() => inflight.delete(key));

	inflight.set(key, task);
	return task;
}

export class DeadlineError extends Error {
	constructor(key: string, deadline: number) {
		super(`"${key}" took longer than ${deadline}ms`);
		this.name = 'DeadlineError';
	}
}

/**
 * Rejects with `onTimeout()` after `ms`. The task keeps running (and still fills the cache),
 * so its own rejection is silenced.
 */
export function withDeadline<T>(task: Promise<T>, ms: number, onTimeout: () => Error): Promise<T> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const timeout = new Promise<never>((_, reject) => {
		timer = setTimeout(() => reject(onTimeout()), ms);
	});

	task.catch(() => {});
	return Promise.race([task, timeout]).finally(() => clearTimeout(timer));
}

/**
 * Fresh values are returned as is. Otherwise upstream is asked; if it fails or takes longer than
 * the policy's timeout, the stale value is served and the request keeps running to update it.
 * While a key is down, its stale value is served without waiting. Errors are never stored:
 * without a stale value they reach the caller.
 */
export async function cached<T>(
	key: string,
	policy: CachePolicy,
	fetcher: () => Promise<T>
): Promise<T> {
	const entry = await read<T>(key);
	if (!entry) return refresh(key, policy, fetcher);

	const now = Date.now();
	if (now - entry.t < policy.ttl * 1000) return entry.v;

	const failed = failedAt.get(key);
	if (failed !== undefined && now - failed < OUTAGE_WINDOW) {
		if (!inflight.has(key) && now - failed >= RETRY_DELAY) {
			refresh(key, policy, fetcher).catch(() => {});
		}
		return entry.v;
	}

	const timeout = policy.timeout ?? STALE_TIMEOUT;

	try {
		return await withDeadline(
			refresh(key, policy, fetcher),
			timeout,
			() => new DeadlineError(key, timeout)
		);
	} catch (err) {
		if (err instanceof DeadlineError) {
			// Still running: it clears this when it succeeds
			failedAt.set(key, Date.now());
			log.debug('Cache', `Serving a stale "${key}"`, err.message);
		} else {
			log.warn('Cache', `Could not refresh "${key}", serving the stale copy`, err);
		}

		return entry.v;
	}
}

export type Revalidation = 'refreshed' | 'skipped' | 'failed' | 'fresh' | 'down';

export interface RevalidateOptions {
	/** ms a stored value may age before it is fetched again */
	maxAge: number;
	/** Fetch a key that holds no value yet. Default true */
	fetchMissing?: boolean;
}

/**
 * Fetches `key` through the same single-flight path as `cached` when its value is older than
 * `maxAge`, even if the policy's TTL is longer. Keys inside their outage window are left to the
 * request path's own retries. Never rejects
 */
export async function revalidate<T>(
	key: string,
	policy: CachePolicy,
	fetcher: () => Promise<T>,
	{ maxAge, fetchMissing = true }: RevalidateOptions
): Promise<Revalidation> {
	const entry = await read<T>(key);
	if (!entry && !fetchMissing) return 'skipped';
	if (entry && Date.now() - entry.t < maxAge) return 'fresh';

	const failed = failedAt.get(key);
	if (failed !== undefined && Date.now() - failed < OUTAGE_WINDOW) return 'down';

	try {
		await refresh(key, policy, fetcher);
		return 'refreshed';
	} catch (err) {
		log.warn('Cache', `Could not refresh "${key}" in the background`, err);
		return 'failed';
	}
}

/** Reads a stored value without fetching it */
export async function peek<T>(key: string): Promise<T | null> {
	const entry = await read<T>(key);
	return entry?.v ?? null;
}

/** Writes many values at once, e.g. an index of IDs built from one response */
export async function storeAll(values: Map<string, unknown>, ttl: number): Promise<void> {
	if (!values.size) return;

	const redis = getRedis();
	const t = Date.now();

	if (!redis) {
		for (const [key, v] of values) remember(key, { v, t });
		return;
	}

	try {
		const pipeline = redis.pipeline();
		for (const [key, v] of values) pipeline.set(key, JSON.stringify({ v, t }), 'EX', ttl);

		await pipeline.exec();
	} catch (err) {
		log.warn('Cache', `Could not store ${values.size} values`, err);
	}
}
