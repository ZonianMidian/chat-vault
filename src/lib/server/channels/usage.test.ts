import type { Translator } from '#lib/server/i18n.ts';

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchChannelEmotes } from './fetchEmotes';
import { channelUsage } from '../api/channels';
import { fetchChannel } from './fetchChannel';

vi.mock('../logger', () => ({
	log: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}));

const registry = vi.hoisted(() => {
	const emote = (id: string) => ({ id, name: id });
	const native = {
		id: 'twitch',
		channel: async () => ({
			provider: 'twitch',
			user: { id: '1' },
			content: { sub: { emotes: [emote('a')], badges: [] } }
		}),
		usage: { channel: vi.fn(), tracksChat: () => true }
	};
	const extension = {
		id: '7tv',
		channelEmotes: {
			twitch: async () => ({ provider: '7tv', bots: [], sets: [{ emotes: [emote('b')] }] })
		},
		usage: { channel: vi.fn() }
	};
	return { native, extension };
});

vi.mock('../providers', () => {
	const providers = [registry.native, registry.extension];
	return {
		providers,
		getServerProvider: (id: string) => providers.find((entry) => entry.id === id) ?? null
	};
});

const ref = { provider: 'twitch', login: 'user' } as const;
const i18n = { locale: 'en', t: (key: string) => key } as Translator;
const counters = [registry.native.usage.channel, registry.extension.usage.channel];

beforeEach(() => {
	counters[0].mockReset().mockResolvedValue({ counts: { a: 4 }, more: false });
	counters[1]
		.mockReset()
		.mockImplementation(async (_id: string, page: number) =>
			page === 1 ? { counts: { removed: 9 }, more: true } : { counts: { b: 2 }, more: false }
		);
});

describe('channel usage', () => {
	it('leaves the sources alone unless the counts are shown', async () => {
		await fetchChannel(ref, i18n, { counts: false });
		await fetchChannelEmotes('1', 'twitch', { counts: false });
		for (const counter of counters) expect(counter).not.toHaveBeenCalled();

		const channel = await fetchChannel(ref, i18n);
		const [entry] = await fetchChannelEmotes('1', 'twitch');
		expect(channel.content.sub?.emotes[0].uses).toBe(4);
		expect(entry.sets[0].emotes[0].uses).toBe(2);
	});

	it('serves one page of one provider', async () => {
		const page = (n: number, platform = 'twitch') =>
			channelUsage(new URLSearchParams({ platform, id: '1', provider: '7tv', page: `${n}` }));

		expect(await page(2)).toEqual({ counts: { b: 2 }, more: false });
		expect(counters[1].mock.calls).toEqual([['1', 2]]);
		expect(counters[0]).not.toHaveBeenCalled();

		expect(await page(1, 'kick')).toEqual({ counts: {}, more: false });
		expect(() => page(11)).toThrow();
	});

	it('leaves a source alone for a while after it fails', async () => {
		counters[1].mockReset().mockRejectedValue(new Error('offline'));
		const query = new URLSearchParams({ platform: 'twitch', id: '2', provider: '7tv' });

		await expect(channelUsage(query)).rejects.toThrow('offline');
		await expect(channelUsage(query)).rejects.toMatchObject({ status: 503 });
		expect(counters[1]).toHaveBeenCalledTimes(1);
	});
});
