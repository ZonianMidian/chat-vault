import type { RequestEvent } from '@sveltejs/kit';

import { type AppConfig, config } from './config';
import { RequestError } from './http';
import { getRedis } from './redis';
import { isIPv6 } from 'node:net';
import { log } from './logger';

const WINDOW = 60;

export class LimitError extends RequestError {
	constructor(
		readonly retryAfter: number,
		readonly max: number
	) {
		super(429, 'status.429');
		this.name = 'LimitError';
	}
}

const memory = { window: 0, hits: new Map<string, number>() };

function countInMemory(key: string, window: number): number {
	if (memory.window !== window) {
		memory.window = window;
		memory.hits.clear();
	}

	const hits = (memory.hits.get(key) ?? 0) + 1;
	memory.hits.set(key, hits);
	return hits;
}

async function count(key: string, window: number): Promise<number> {
	const redis = getRedis();
	if (!redis) return countInMemory(key, window);

	try {
		const name = `limit:${key}:${window}`;
		const results = await redis.multi().incr(name).expire(name, WINDOW).exec();
		const hits = results?.[0][1];
		if (typeof hits !== 'number' || results?.[1][0])
			throw new Error('Counter transaction failed');
		return hits;
	} catch (err) {
		log.warn('Limit', `Could not count "${key}" in Redis`, err);
		return countInMemory(key, window);
	}
}

export async function limit(action: string, address: string, max: number): Promise<void> {
	const seconds = Date.now() / 1000;
	const window = Math.floor(seconds / WINDOW);

	if ((await count(`${action}:${address}`, window)) > max) {
		throw new LimitError(Math.ceil((window + 1) * WINDOW - seconds), max);
	}
}

/** IPv6 clients are limited per /64 */
export function networkOf(address: string): string {
	if (!isIPv6(address)) return address;
	const normalized = new URL(`http://[${address.split('%')[0]}]`).hostname.slice(1, -1);
	const mapped = normalized.match(/^::ffff:([\da-f]+):([\da-f]+)$/);
	if (mapped) {
		return mapped
			.slice(1)
			.flatMap((part) => {
				const word = parseInt(part, 16);
				return [word >> 8, word & 255];
			})
			.join('.');
	}

	const [start, end] = normalized.split('::').map((part) => (part ? part.split(':') : []));
	const missing = end ? 8 - start.length - end.length : 0;

	return [...start, ...Array(missing).fill('0'), ...(end ?? [])]
		.slice(0, 4)
		.map((group) => parseInt(group, 16).toString(16))
		.join(':');
}

let warned = false;

function readAddress({ request, getClientAddress }: RequestEvent): string {
	if (
		!warned &&
		!config.server.addressHeader &&
		!process.env.ADDRESS_HEADER &&
		['x-forwarded-for', 'forwarded', 'x-real-ip', 'cf-connecting-ip'].some((name) =>
			request.headers.has(name)
		)
	) {
		warned = true;
		log.warn(
			'Limit',
			'There is a proxy, but "server.addressHeader" is empty: every visitor shares the same limits'
		);
	}

	try {
		return networkOf(getClientAddress());
	} catch {
		return 'unknown';
	}
}

export const limitVisitor = (
	event: RequestEvent,
	action: keyof AppConfig['limits']
): Promise<void> => limit(action, readAddress(event), config.limits[action]);
