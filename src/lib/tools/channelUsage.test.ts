import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import { ChannelUsage } from './channelUsage.svelte';

const pages = [{ a: 9, b: 7 }, { c: 5 }, { d: 1 }];
const requested: string[] = [];
let failing = false;

beforeEach(() => {
	requested.length = 0;
	failing = false;
	vi.stubGlobal('fetch', async (input: string) => {
		const query = new URL(input, 'http://localhost').searchParams;
		const page = Number(query.get('page'));
		requested.push(`${query.get('provider')}:${page}`);
		if (failing) return new Response(null, { status: 503 });
		return Response.json({ counts: pages[page - 1], more: page < pages.length });
	});
	vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

it('asks for the pages of one provider until the source runs out', async () => {
	const usage = new ChannelUsage('twitch', '1');
	usage.follow('7tv', ['a', 'unused']);
	await settle();

	expect(requested).toEqual(['7tv:1', '7tv:2', '7tv:3']);
	expect(usage.of('7tv')).toMatchObject({ counts: { a: 9, b: 7, c: 5, d: 1 }, more: false });
	expect(usage.of('twitch')).toBeUndefined();
});

it('stops once every emote has its count, and asks for nothing without emotes', async () => {
	const usage = new ChannelUsage('twitch', '1');
	usage.follow('7tv', ['a', 'c']);
	usage.follow('ffz', []);
	await settle();

	expect(requested).toEqual(['7tv:1', '7tv:2']);
});

it('pauses when the tab changes and goes on from the same page', async () => {
	const usage = new ChannelUsage('twitch', '1');
	usage.follow('7tv', ['d'])();
	await settle();
	expect(requested).toEqual(['7tv:1']);

	usage.follow('7tv', ['d'])();
	usage.follow('7tv', ['d']);
	await settle();
	expect(requested).toEqual(['7tv:1', '7tv:2', '7tv:3']);
});

it('keeps what arrived before a failure and retries that page later', async () => {
	const usage = new ChannelUsage('twitch', '1');
	usage.follow('7tv', ['a']);
	await settle();

	failing = true;
	usage.follow('7tv', ['d']);
	await settle();
	expect(usage.of('7tv')?.counts).toEqual({ a: 9, b: 7 });

	failing = false;
	usage.follow('7tv', ['c']);
	await settle();
	expect(requested).toEqual(['7tv:1', '7tv:2', '7tv:2']);
	expect(usage.of('7tv')?.counts).toEqual({ a: 9, b: 7, c: 5 });
});
