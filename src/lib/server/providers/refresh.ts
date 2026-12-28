import type { Revalidation } from '../cache';
import type { ServerEntry } from './index';

import { supportedLocales, defaultLocale } from '#lib/i18n/index.ts';
import { submitNewPages, checkIndexNow } from '../indexnow';
import { createTranslator, loadAllLocales } from '../i18n';
import { trackRecords } from '../metadata/records';
import { revalidator } from './cache';
import { building } from '$app/env';
import { providers } from './index';
import { config } from '../config';
import { log } from '../logger';

/** ms a global list may age before the background refresh fetches it again */
export const GLOBALS_MAX_AGE = config.cache.globalsMaxAge * 1000;
/** ms between checks, each check only fetches the lists past `GLOBALS_MAX_AGE` */
export const GLOBALS_CHECK_INTERVAL = 60 * 1000;

export interface RefreshJob {
	name: string;
	run(): Promise<Revalidation>;
}

/**
 * Global emotes and paints, and global badges in each locale. Badge lists are keyed by locale: the default
 * one is always kept warm, the others only once a visitor has cached them, so a locale nobody
 * reads costs no upstream requests
 */
export function globalJobs(entries: readonly ServerEntry[], maxAge: number): RefreshJob[] {
	return entries.flatMap(({ id, globalEmotes, globalBadges, globalPaints }) => {
		const jobs: RefreshJob[] = [];

		const emotes = revalidator(globalEmotes);
		if (emotes) jobs.push({ name: `${id}:globalEmotes`, run: () => emotes({ maxAge }) });

		const paints = revalidator(globalPaints);
		if (paints) jobs.push({ name: `${id}:globalPaints`, run: () => paints({ maxAge }) });

		const badges = revalidator(globalBadges);
		if (badges) {
			for (const locale of supportedLocales) {
				jobs.push({
					name: `${id}:globalBadges:${locale}`,
					run: () =>
						badges(
							{ maxAge, fetchMissing: locale === defaultLocale },
							createTranslator(locale)
						)
				});
			}
		}

		return jobs;
	});
}

export interface Refresher {
	/** One pass over the jobs, a call while a pass is running joins it */
	run(): Promise<void>;
	stop(): void;
}

/**
 * Runs the jobs now and then every `interval` ms, one at a time so no provider gets a burst.
 * Errors are logged, never thrown, and the timer does not keep the process alive
 */
export function startRefresher(
	jobs: () => Promise<RefreshJob[]> | RefreshJob[],
	interval: number
): Refresher {
	let running: Promise<void> | null = null;

	const pass = async () => {
		const done: Partial<Record<Revalidation, string[]>> = {};

		for (const job of await jobs()) {
			const outcome = await job.run().catch((err: unknown) => {
				log.warn('Refresh', `${job.name} failed`, err);
				return 'failed' as const;
			});
			(done[outcome] ??= []).push(job.name);
		}

		if (done.refreshed) log.debug('Refresh', `Refreshed ${done.refreshed.join(', ')}`);
		if (done.failed) log.warn('Refresh', `Could not refresh ${done.failed.join(', ')}`);
		if (done.down) log.debug('Refresh', `Left ${done.down.join(', ')} to their outage retries`);
	};

	const run = () => {
		running ??= pass()
			.catch((err: unknown) => log.error('Refresh', 'The refresh pass failed', err))
			.finally(() => (running = null));
		return running;
	};

	const timer = setInterval(run, interval);
	timer.unref();
	void run();

	return { run, stop: () => clearInterval(timer) };
}

let submittedAt = 0;

/** Building the sitemap on every check would be wasted, the lists change less often */
async function submitDuePages(): Promise<Revalidation> {
	if (Date.now() - submittedAt < GLOBALS_MAX_AGE) return 'skipped';
	submittedAt = Date.now();

	const outcome = await submitNewPages();
	// There may be more left for the next check
	if (outcome === 'refreshed') submittedAt = 0;
	return outcome;
}

const state = globalThis as typeof globalThis & { __chatVaultRefresher?: Refresher };

/** Keeps global emote and badge lists warm. Off in builds, tests and with `globalsMaxAge: 0` */
export function startGlobalRefresh(): void {
	if (building || process.env.VITEST || GLOBALS_MAX_AGE <= 0) return;

	checkIndexNow();

	// Dev reloads the hooks: one timer per process
	state.__chatVaultRefresher?.stop();
	state.__chatVaultRefresher = startRefresher(async () => {
		await loadAllLocales();
		return [
			...globalJobs(providers, GLOBALS_MAX_AGE),
			// After the lists they compare
			...providers.flatMap((entry) =>
				(entry.dates?.track ?? []).map((kind) => ({
					name: `${entry.id}:track:${kind}`,
					run: () => trackRecords(kind, entry, GLOBALS_MAX_AGE)
				}))
			),
			// Last, so it sees the lists the other jobs just refreshed
			{ name: 'indexnow', run: submitDuePages }
		];
	}, GLOBALS_CHECK_INTERVAL);

	log.info(
		'Refresh',
		`Global lists older than ${GLOBALS_MAX_AGE / 60_000} min refresh every ${GLOBALS_CHECK_INTERVAL / 60_000} min`
	);
}
