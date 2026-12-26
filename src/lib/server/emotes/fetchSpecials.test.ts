import { fetchSpecialEmoteArchive, fetchSpecialEmotes } from './fetchSpecials';
import { findCollectibles } from '#lib/providers/kick/specials.server.ts';
import { hiddenEmojis } from '#lib/providers/youtube/samples.server.ts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { config } from '#lib/server/config.ts';

vi.mock('#lib/server/logger.ts', () => ({
	log: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}));
vi.mock('#lib/server/redis.ts', () => ({ getRedis: () => null }));

const { oauth } = config.twitch;

afterEach(() => {
	config.twitch.oauth = oauth;
	vi.unstubAllGlobals();
});

/** Answers by URL, 503 to anything else */
function upstream(routes: [RegExp, unknown][]) {
	const fetch = vi.fn(async (input: string | URL) => {
		const body = routes.find(([route]) => route.test(String(input)))?.[1];
		return body === undefined ? new Response(null, { status: 503 }) : Response.json(body);
	});
	vi.stubGlobal('fetch', fetch);
	return fetch;
}

describe('special emotes', () => {
	it('finds the Kick collectibles in chat messages', () => {
		const emotes = findCollectibles([
			'[emote:5748047:collectiblesAloo] hi [emote:5748047:collectiblesAloo]',
			'[emote:37226:KEKW] collectiblesTROLL',
			'[emote:6506583:collectibles95-5]'
		]);

		expect(emotes).toEqual([
			{
				id: '5748047',
				name: 'collectiblesAloo',
				image: 'https://files.kick.com/emotes/5748047/fullsize',
				type: 'COLLECTIONS',
				owner: null,
				provider: 'kick'
			},
			{
				id: '6506583',
				name: 'collectibles95-5',
				image: 'https://files.kick.com/emotes/6506583/fullsize',
				type: 'COLLECTIONS',
				owner: null,
				provider: 'kick'
			}
		]);
	});

	it('completes a partial list with the records and only reads the files of the new ones', async () => {
		const webp = 'RIFF\x16\0\0\0WEBPVP8X\x0a\0\0\0\x02\0\0\0\0\0\0\0\0\0';
		const fetch = vi.fn(async (input: string | URL) => {
			const url = String(input);
			if (url.includes('/livestreams'))
				return Response.json({ data: { livestreams: [{ channel: { id: 1 } }] } });
			if (url.includes('/history'))
				return Response.json({
					data: { messages: [{ content: '[emote:99999999:collectiblesNew]' }] }
				});
			return new Response(Buffer.from(webp, 'latin1'));
		});
		vi.stubGlobal('fetch', fetch);
		const emotes = await fetchSpecialEmotes('kick');

		expect(emotes.find(({ id }) => id === '99999999')).toMatchObject({
			name: 'collectiblesNew',
			type: 'COLLECTIONS',
			animated: true
		});
		expect(emotes.find(({ id }) => id === '5747938')).toMatchObject({
			name: 'collectiblesWaiting',
			animated: false,
			createdAt: '2026-06-29T04:15:59.000Z'
		});
		const files = fetch.mock.calls.filter(([url]) => String(url).includes('files.kick.com'));
		expect(files).toHaveLength(1);
	});

	it('serves the records of Twitch without a token and with a failed answer', async () => {
		const fetch = upstream([]);
		config.twitch.oauth = '';
		const emotes = await fetchSpecialEmotes('twitch');

		expect(fetch).not.toHaveBeenCalled();
		expect(emotes.find(({ id }) => id === '303550178')).toMatchObject({
			name: 'FallGuysFall',
			setId: '302177316'
		});
		expect(emotes.some(({ name }) => name === 'TwitchCop')).toBe(false);
	});

	it('keeps the retired ones apart', async () => {
		config.twitch.oauth = '';
		upstream([]);
		const emotes = await fetchSpecialEmoteArchive();

		expect(emotes.find(({ id }) => id === '426175')).toMatchObject({
			name: 'TwitchCop',
			deleted: true,
			deletedAt: '2020-06-03T00:00:00.000Z'
		});
		const hidden = emotes.find(({ name }) => name === ':ytg:');
		expect(hidden?.createdAt).toBe('2018-10-18T17:02:45.731Z');
		expect(hidden?.deleted).toBeUndefined();
		expect(hidden?.type).toBe('HIDDEN');
	});

	it('tells the YouTube emojis that the picker does not list', async () => {
		const emoji = (emojiId: string) => ({ emojiId });
		const emojis = [emoji('a'), emoji('b')];
		const picker = { emojiPickerCategoryRenderer: { emojiIds: ['a'] } };

		expect(hiddenEmojis(emojis, { emojiPicker: [picker] })).toEqual([emoji('b')]);
		expect(hiddenEmojis(emojis, {})).toEqual([]);
	});
});
