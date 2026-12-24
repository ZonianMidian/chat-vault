import {
	objectIdToBase58,
	base58ToObjectId,
	ULIDToObjectId,
	objectIdToUlid,
	objectIdDate,
	isBase58Id,
	ulidDate
} from './utils/ids';
import { getChannelByLink, getChannelInfo } from './channels/getChannelByLink';
import { getEmoteByLink } from './emotes/getEmoteByLink';
import { resolveProvider } from './providers';
import { describe, expect, it } from 'vitest';

const OBJECT_ID = '60ae958e229664e8667aea38';

describe('ids', () => {
	it('converts ObjectIds to ULIDs and back', () => {
		const ulid = objectIdToUlid(OBJECT_ID);

		expect(ulid).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);
		expect(ULIDToObjectId(ulid)).toBe(OBJECT_ID);
		expect(ulidDate(ulid)).toBe(objectIdDate(OBJECT_ID));
	});

	it('converts ObjectIds to base58 and back', () => {
		const short = objectIdToBase58(OBJECT_ID);

		expect(isBase58Id(short)).toBe(true);
		expect(base58ToObjectId(short)).toBe(OBJECT_ID);
	});
});

describe('providers', () => {
	it.each([
		['7TV', '7tv'],
		['BetterTTV', 'bttv'],
		['yt', 'youtube']
	])('resolves %s to %s', (alias, provider) => {
		expect(resolveProvider(alias)).toBe(provider);
	});

	it('ignores unknown names and inherited properties', () => {
		expect(resolveProvider('myspace')).toBeNull();
		expect(resolveProvider('constructor')).toBeNull();
		expect(resolveProvider('__proto__')).toBeNull();
	});
});

describe('emote links', () => {
	const ulid = objectIdToUlid(OBJECT_ID);

	it.each([
		[`https://7tv.app/emotes/${ulid}`, { provider: '7tv', id: ulid }],
		[`https://jiltv.app/emotes/${ulid.toLowerCase()}`, { provider: 'jiltv', id: ulid }],
		[`7tv.app/emotes/${OBJECT_ID}`, { provider: '7tv', id: ulid }],
		[`https://betterttv.com/emotes/${OBJECT_ID}`, { provider: 'bttv', id: OBJECT_ID }],
		[
			'https://www.frankerfacez.com/emoticon/128054-OMEGALUL',
			{ provider: 'ffz', id: '128054' }
		],
		[
			'https://static-cdn.jtvnw.net/emoticons/v2/25/default/dark/3.0',
			{ provider: 'twitch', id: '25' }
		],
		['https://chatvau.lt/emote/ffz/128054', { provider: 'ffz', id: '128054' }]
	])('reads %s', (link, match) => {
		expect(getEmoteByLink(link)).toEqual(match);
	});

	it('ignores other hosts and unknown providers', () => {
		expect(getEmoteByLink('https://not7tv.app/emotes/123')).toBeNull();
		expect(getEmoteByLink('https://chatvau.lt/emote/myspace/1')).toBeNull();
	});
});

describe('channel links', () => {
	it.each([
		['https://www.twitch.tv/ZonianMidian', '/channel/twitch/zonianmidian'],
		['twitch.tv/zonianmidian/videos', '/channel/twitch/zonianmidian'],
		['https://kick.com/xQc', '/channel/kick/xqc'],
		['https://www.youtube.com/@Example', '/channel/youtube/Example']
	])('reads %s', (link, path) => {
		expect(getChannelByLink(link)).toBe(path);
	});

	it('ignores look-alike hosts and system pages', () => {
		expect(getChannelInfo('https://twitch.tv.example.com/zonianmidian')).toBeNull();
		expect(getChannelInfo('https://nottwitch.tv/zonianmidian')).toBeNull();
		expect(getChannelInfo('https://www.twitch.tv/directory')).toBeNull();
	});
});
