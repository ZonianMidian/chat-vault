import type { UsageCounts, LateCounts, UsagePage } from '#lib/utils/usage.ts';
import type { ChannelData, Emotes, Set } from '#lib/types/common.ts';

import { withContentCounts, USAGE_PAGES, withUses } from '#lib/utils/usage.ts';
import { DeadlineError, withDeadline } from '../cache';
import { getServerProvider } from '../providers';
import { ProviderError } from '../http';
import { log } from '../logger';

export { countsFor, withUses, badgeKey } from '#lib/utils/usage.ts';

/** ms a page waits for countsm, the request keeps running and fills the cache */
export const USAGE_DEADLINE = 1500;
/** For counts on the critical path */
export const CRITICAL_DEADLINE = 800;
/** ms a streamed count may take after its page was sent */
const LATE_LIMIT = 20_000;
const BACKOFF = 10 * 60 * 1000;
const BACKOFF_LIMIT = 500;

const failedUntil = new Map<string, number>();

function backOff(key: string): void {
	failedUntil.delete(key);
	failedUntil.set(key, Date.now() + BACKOFF);

	const oldest = failedUntil.keys().next();
	if (failedUntil.size > BACKOFF_LIMIT && !oldest.done) failedUntil.delete(oldest.value);
}

function isBackingOff(key: string): boolean {
	const until = failedUntil.get(key);
	if (until === undefined) return false;
	if (until > Date.now()) return true;

	failedUntil.delete(key);
	return false;
}

export interface CountOptions {
	/** `false` leaves the usage sources alone, for whoever does not show the counts */
	counts?: boolean;
}

/**
 * Counts a page could not wait for. Each source hands its request over when it misses the
 * deadline, and the page streams them all in one promise
 */
export class LateUsage {
	readonly #tasks = new Map<string, Promise<null | UsageCounts>>();
	readonly #shown = new Map<string, globalThis.Set<string>>();

	add(key: string, task: Promise<null | UsageCounts>): void {
		this.#tasks.set(
			key,
			withDeadline(task, LATE_LIMIT, () => new DeadlineError(key, LATE_LIMIT)).catch(
				() => null
			)
		);
	}

	/** Streams only these entries of `key`, counts cover every emote ever used in a chat */
	show(key: string, ids: Iterable<string>): void {
		const shown = this.#shown.get(key) ?? new globalThis.Set();
		for (const id of ids) shown.add(id);
		this.#shown.set(key, shown);
	}

	/** Once `sources` settle, the late counts that arrived, by key. Never rejects */
	async collect(...sources: Promise<unknown>[]): Promise<LateCounts> {
		await Promise.allSettled(sources);

		const late: LateCounts = {};
		for (const [key, task] of this.#tasks) {
			const counts = await task;
			const shown = this.#shown.get(key);
			if (counts) {
				late[key] = shown
					? Object.fromEntries(Object.entries(counts).filter(([id]) => shown.has(id)))
					: counts;
			}
		}
		return late;
	}
}

/**
 * Never rejects. The counter is cached by the registry, this only bounds the wait. With `late`,
 * a request that misses the deadline goes on to the page under `late.key`
 */
function load<T extends UsageCounts>(
	key: string,
	counter: () => Promise<T>,
	deadline: number,
	late?: { usage: LateUsage | undefined; key: string }
): Promise<null | T> {
	if (isBackingOff(key)) return Promise.resolve(null);

	const task = counter();
	task.catch(() => backOff(key));

	return withDeadline(task, deadline, () => new DeadlineError(key, deadline)).catch(
		(err: unknown) => {
			if (!(err instanceof DeadlineError)) log.warn('Usage', `Could not load "${key}"`, err);
			else late?.usage?.add(late.key, task);
			return null;
		}
	);
}

type ChatCounter = (page: number) => Promise<UsagePage>;

function chatCounter(platform: string, channelId: string, provider: string): ChatCounter | null {
	const counter = getServerProvider(provider)?.usage?.channel;
	return counter && getServerProvider(platform)?.usage?.tracksChat?.(channelId)
		? (page) => counter(channelId, page)
		: null;
}

const chatKey = (provider: string, channelId: string) => `channel:${provider}:${channelId}`;

async function everyPage(counter: ChatCounter): Promise<UsageCounts> {
	const all: UsageCounts = {};
	for (let page = 1; page <= USAGE_PAGES; page++) {
		const { counts, more } = await counter(page);
		Object.assign(all, counts);
		if (!more) break;
	}
	return all;
}

/** One page of what `channelUsage` puts together, for whoever shows the counts as they arrive */
export async function channelUsagePage(
	platform: string,
	channelId: string,
	provider: string,
	page: number
): Promise<UsagePage> {
	const counter = chatCounter(platform, channelId, provider);
	if (!counter) return { counts: {}, more: false };

	const key = chatKey(provider, channelId);
	if (isBackingOff(key)) throw new ProviderError(`[${provider}] Channel Usage`, 503);

	return counter(page).catch((err) => {
		backOff(key);
		throw err;
	});
}

/** Uses of `provider`'s emotes in the chat of a `platform` channel */
export function channelUsage(
	platform: string,
	channelId: string,
	provider: string,
	deadline = USAGE_DEADLINE,
	late?: LateUsage
): Promise<null | UsageCounts> {
	const counter = chatCounter(platform, channelId, provider);
	if (!counter) return Promise.resolve(null);

	return load(chatKey(provider, channelId), () => everyPage(counter), deadline, {
		usage: late,
		key: provider
	});
}

export function badgeUsage(
	provider: string,
	deadline = USAGE_DEADLINE,
	late?: LateUsage
): Promise<null | UsageCounts> {
	const counter = getServerProvider(provider)?.usage?.globalBadges;

	return counter
		? load(`badges:${provider}`, counter, deadline, { usage: late, key: provider })
		: Promise.resolve(null);
}

export function paintUsage(
	provider: string,
	deadline = USAGE_DEADLINE,
	late?: LateUsage
): Promise<null | UsageCounts> {
	const counter = getServerProvider(provider)?.usage?.globalPaints;

	return counter
		? load(`paints:${provider}`, counter, deadline, { usage: late, key: provider })
		: Promise.resolve(null);
}

export function withoutChannelCount<T extends Emotes>(emote: T): T {
	if (emote.channelCount === undefined) return emote;
	const copy = { ...emote };
	delete copy.channelCount;
	return copy;
}

/** Counted in the channel's own chat */
export async function withContentUsage(
	channel: ChannelData,
	deadline = CRITICAL_DEADLINE
): Promise<ChannelData> {
	const { provider, user } = channel;
	return withContentCounts(channel, await channelUsage(provider, user.id, provider, deadline));
}

/** Counted in the chat of the channel that owns the set */
export async function withSetUsage(
	set: Set,
	deadline = CRITICAL_DEADLINE,
	late?: LateUsage
): Promise<Set> {
	const owner = set.owner;
	if (!owner?.id) return set;

	late?.show(
		set.provider,
		set.emotes.map((emote) => emote.id)
	);

	const counts = await channelUsage(owner.platform, owner.id, set.provider, deadline, late);
	return counts ? { ...set, emotes: withUses(set.emotes, counts) } : set;
}
