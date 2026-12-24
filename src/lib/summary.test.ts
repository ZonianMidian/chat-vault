import type { ChannelData, Emote, User, Set } from '#lib/types/common.ts';

import { unwrapFunctionStore, format } from 'svelte-i18n';
import { channelSummary, emoteSummary } from './summary';
import { beforeAll, describe, expect, it } from 'vitest';
import { loadLocale } from '#lib/i18n/index.ts';

const translate = unwrapFunctionStore(format);
const writer = (locale: string) => ({
	locale,
	t: (id: string, options?: { values: Record<string, string | number> }) =>
		translate(id, { locale, ...options })
});
const es = writer('es');
const en = writer('en');

const user = (username: string): User => ({ username, platform: 'twitch', source: '' });
const base = { id: '1', provider: '7tv', name: 'X', animated: true, global: false, tags: [] };

describe('descriptions for search engines', () => {
	beforeAll(() => Promise.all([loadLocale('en'), loadLocale('es')]));

	it('tells where an emote is and how to get it', () => {
		const emote = {
			...base,
			owner: user('Ada'),
			channels: { total: 980, list: [] },
			type: 'SUBSCRIPTIONS',
			tier: 2,
			tags: ['cat'],
			createdAt: new Date('2024-03-05T23:30:00Z')
		} as unknown as Emote;
		expect(emoteSummary(emote, null, es)).toBe(
			'X es un emote animado de 7TV subido por Ada. Está en 980 canales. Se consigue con una suscripción de nivel 2. Se creó el 5 de marzo de 2024. Etiquetas: cat.'
		);
		expect(emoteSummary({ ...emote, global: true }, null, en)).not.toContain('980');
	});

	it('counts what a channel has here and in its extensions', () => {
		const content = {
			sub: { emotes: [{ id: '1' }, { id: '2' }], badges: [{ id: 'sub', version: '0' }] },
			subT2: { emotes: [{ id: '2' }], badges: [] }
		};
		const channel = {
			provider: 'twitch',
			user: { username: 'Ada', followers: 5, createdAt: null, bio: 'Hi' },
			content
		} as unknown as ChannelData;
		const set = { mainSet: true, emotes: [{ id: '1' }] } as unknown as Set;
		const extensions = [{ provider: '7tv', bots: [], sets: [{ ...set, mainSet: false }, set] }];
		expect(channelSummary(channel, extensions, en)).toMatch(
			/5 followers\. It offers 2 emotes and 1 badge\. It also uses 1 emote from 7TV\. Hi$/
		);
	});
});
