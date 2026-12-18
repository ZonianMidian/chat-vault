import type { ProviderMeta } from '#lib/providers/types.ts';
import type { ServerProvider } from './types';
import type { RefreshJob } from './refresh';
import type { ServerEntry } from './index';
import type { Translator } from '../i18n';

import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { startRefresher, globalJobs } from './refresh';
import { withCache } from './cache';
import { peek } from '../cache';

const redis = vi.hoisted(() => {
	const store = new Map<string, string>();
	return {
		store,
		client: {
			get: async (key: string) => store.get(key) ?? null,
			set: async (key: string, value: string) => {
				store.set(key, value);
				return 'OK';
			}
		}
	};
});

vi.mock('../redis', () => ({ getRedis: () => redis.client }));

const log = vi.hoisted(() => ({ debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }));
vi.mock('../logger', () => ({ log }));

const HOUR = 60 * 60 * 1000;
const START = 1_000_000;

const flush = () => vi.advanceTimersByTimeAsync(0);

beforeEach(() => {
	vi.useFakeTimers({ now: START });
	vi.clearAllMocks();
});

afterEach(() => {
	vi.useRealTimers();
});

describe('startRefresher', () => {
	const job = (run: RefreshJob['run'], name = 'job'): RefreshJob => ({ name, run });

	it('runs at once, then every interval, on an unref’d timer', async () => {
		const setInterval = vi.spyOn(globalThis, 'setInterval');
		const run = vi.fn(async () => 'fresh' as const);

		const refresher = startRefresher(() => [job(run)], 1000);
		await flush();
		expect(run).toHaveBeenCalledTimes(1);

		const timer = setInterval.mock.results[0].value as NodeJS.Timeout;
		expect(timer.hasRef()).toBe(false);

		await vi.advanceTimersByTimeAsync(2000);
		expect(run).toHaveBeenCalledTimes(3);

		refresher.stop();
		await vi.advanceTimersByTimeAsync(5000);
		expect(run).toHaveBeenCalledTimes(3);
	});

	it('never overlaps passes', async () => {
		let release = () => {};
		const run = vi.fn(
			() => new Promise<'refreshed'>((resolve) => (release = () => resolve('refreshed')))
		);

		const refresher = startRefresher(() => [job(run)], 1000);
		await vi.advanceTimersByTimeAsync(3500);
		expect(run).toHaveBeenCalledTimes(1);

		release();
		await flush();
		await vi.advanceTimersByTimeAsync(1000);
		expect(run).toHaveBeenCalledTimes(2);

		refresher.stop();
	});

	it('logs failures and keeps going', async () => {
		const after = vi.fn(async () => 'refreshed' as const);
		const jobs = vi.fn(() => [
			job(async () => {
				throw new Error('boom');
			}, 'broken'),
			job(after, 'healthy')
		]);

		const refresher = startRefresher(jobs, 1000);
		await flush();

		expect(after).toHaveBeenCalledTimes(1);
		expect(log.warn).toHaveBeenCalledWith('Refresh', 'broken failed', expect.any(Error));
		expect(log.info).toHaveBeenCalledWith('Refresh', 'Refreshed healthy');

		jobs.mockImplementationOnce(() => {
			throw new Error('no jobs');
		});
		await vi.advanceTimersByTimeAsync(1000);
		expect(log.error).toHaveBeenCalled();

		await vi.advanceTimersByTimeAsync(1000);
		expect(after).toHaveBeenCalledTimes(2);

		refresher.stop();
	});
});

describe('globalJobs', () => {
	let n = 0;

	function provider(server: Partial<ServerProvider>): ServerEntry {
		const meta: ProviderMeta = {
			id: `test${++n}`,
			name: 'Test',
			website: 'https://example.com',
			order: n,
			kind: 'platform'
		};
		const full = { emote: vi.fn(), globalEmotes: vi.fn(async () => []), ...server };
		return { ...withCache(meta, full as ServerProvider), id: meta.id, meta };
	}

	const runAll = async (jobs: RefreshJob[]) => {
		const outcomes: Record<string, string> = {};
		for (const job of jobs) outcomes[job.name] = await job.run();
		return outcomes;
	};

	it('refreshes global emotes once they are older than the max age', async () => {
		let version = 0;
		const entry = provider({ globalEmotes: async () => [{ version: ++version }] as never });

		await entry.globalEmotes();
		const jobs = globalJobs([entry], HOUR);

		vi.setSystemTime(START + HOUR - 1);
		expect(await runAll(jobs)).toEqual({ [`${entry.id}:globalEmotes`]: 'fresh' });

		vi.setSystemTime(START + HOUR);
		expect(await runAll(jobs)).toEqual({ [`${entry.id}:globalEmotes`]: 'refreshed' });
		expect(await peek(`provider:${entry.id}:globalEmotes:all`)).toEqual([{ version: 2 }]);
	});

	it('keeps the default locale of global badges warm and other locales once cached', async () => {
		const globalBadges = vi.fn(async (i18n: Translator) => [{ locale: i18n.locale }] as never);
		const entry = provider({ globalBadges });
		const jobs = globalJobs([entry], HOUR);
		const name = (locale: string) => `${entry.id}:globalBadges:${locale}`;

		expect(await runAll(jobs)).toMatchObject({
			[name('en')]: 'refreshed',
			[name('es')]: 'skipped'
		});
		expect(globalBadges).toHaveBeenCalledTimes(1);

		await entry.globalBadges!({ locale: 'es' } as Translator);
		vi.setSystemTime(START + HOUR);

		expect(await runAll(jobs)).toMatchObject({
			[name('en')]: 'refreshed',
			[name('es')]: 'refreshed'
		});
		expect(await peek(`provider:${entry.id}:globalBadges:es`)).toEqual([{ locale: 'es' }]);
	});

	it('skips providers without global badges and capabilities with caching off', () => {
		const entry = provider({ cache: { globalEmotes: false } });
		expect(globalJobs([entry], HOUR)).toEqual([]);
	});
});
