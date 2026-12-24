import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { linkPreview, isCrawler, deferred } from './crawlers';

const GOOGLEBOT = 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)';
const BINGBOT = 'Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)';
const CHROME = 'Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/143.0 Safari/537.36';

const event = (agent: string, isDataRequest = false) => ({
	isDataRequest,
	request: new Request('https://vault.example/', { headers: { 'user-agent': agent } })
});

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe('linkPreview', () => {
	it.each([
		['Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)', 'moving'],
		['chatterino-api-cache/2.0.3 link-resolver', 'small'],
		['WhatsApp/2.23.20.0', 'still'],
		[CHROME, null]
	])('%s gets %s cards', (agent, expected) => {
		expect(linkPreview(event(agent).request)).toBe(expected);
	});
});

describe('deferred', () => {
	it('recognizes search engines only', () => {
		expect(isCrawler(event(GOOGLEBOT).request)).toBe(true);
		expect(isCrawler(event(BINGBOT).request)).toBe(true);
		expect(isCrawler(event(CHROME).request)).toBe(false);
	});

	it('streams to visitors and on client navigation', async () => {
		const work = { list: Promise.resolve([1]) };
		expect((await deferred(event(CHROME), work)).list).toBe(work.list);
		expect((await deferred(event(GOOGLEBOT, true), work)).list).toBe(work.list);
	});

	it('puts the content in the page for crawlers', async () => {
		const list = Promise.resolve([1]);
		expect(await deferred(event(GOOGLEBOT), { list })).toEqual({ list: [1] });
	});

	it('streams what misses the deadline', async () => {
		const slow = new Promise<number>(() => {});
		const result = deferred(event(BINGBOT), { slow, fast: Promise.resolve(1) });
		await vi.advanceTimersByTimeAsync(6000);
		expect(await result).toEqual({ slow, fast: 1 });
	});
});
