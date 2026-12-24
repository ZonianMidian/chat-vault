import type { Emotes, Badge, Emote, User } from '#lib/types/common.ts';
import type { ComponentProps } from 'svelte';

import {
	collectionSchema,
	channelSchema,
	itemPreview,
	setSchema,
	itemCard,
	toJsonLd
} from '#lib/seo.ts';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { loadLocale } from '#lib/i18n/index.ts';
import { render } from 'svelte/server';
import { page } from '$app/state';

import Seo from '#lib/components/Seo.svelte';

vi.mock('$app/state', () => ({ page: {} }));

const origin = 'https://vault.example';
const owner: User = { username: 'Ada', platform: 'twitch', source: 'https://twitch.tv/ada' };
const image = '//cdn.example/3x.webp';
const entry: Emotes = { id: 'a b', name: 'Wave', provider: 'ttv', image, owner: 'Ada' };

beforeAll(() => loadLocale('en'));

function head(
	path: string,
	props: ComponentProps<typeof Seo> = {},
	status = 200,
	linkPreview: App.PageData['linkPreview'] = null
) {
	Object.assign(page, {
		url: new URL(path, origin),
		data: {
			origin,
			locale: 'en',
			locales: [{ code: 'en' }, { code: 'pt-BR' }],
			theme: null,
			linkPreview
		},
		status,
		error: status >= 400 ? { message: 'Error' } : null
	});
	return render(Seo, { props }).head;
}

function schemas(html: string) {
	const json = html.match(/<script type="application\/ld\+json">(.+?)<\/script>/)?.[1];
	expect(json).toBeDefined();
	expect(json).not.toContain('<');
	return JSON.parse(json!);
}

describe('page metadata', () => {
	it('indexes the API docs and excludes failed responses', () => {
		const api = head('/api');
		expect(api).toContain('API documentation | Chat Vault');
		expect(api).not.toContain('noindex');
		expect(schemas(api)[1]['@type']).toBe('WebPage');
		const error = head('/missing', { noindex: true }, 404);
		expect(error).toContain('noindex, follow');
		expect(error).not.toContain('rel="canonical"');
		expect(error).not.toContain('application/ld+json');
	});

	it('preserves untrusted names without closing the script element', () => {
		const name = '</script><script>alert("Hello & goodbye")</script>';
		const empty = { emotes: [], badges: [] };
		expect(schemas(toJsonLd({ name }))).toEqual({ name });
		const [, profile, trail] = schemas(
			head('/channel/twitch/ada', {
				title: name,
				pageType: 'ProfilePage',
				breadcrumbs: [{ name: 'Channels', path: '/channel/search' }, { name }],
				schema: channelSchema(
					{
						provider: 'twitch',
						source: owner.source,
						content: {
							follower: empty,
							bits: empty,
							special: empty,
							campaign: empty,
							sub: null,
							subT2: null,
							subT3: null
						},
						user: {
							id: '1',
							username: name,
							slug: 'ada',
							followers: 0,
							socials: [],
							images: { avatar: image, banner: null },
							color: null,
							backgroundColor: '#000',
							createdAt: null,
							bio: null,
							roles: { isAffiliate: false, isPartner: false, isStaff: false },
							badge: null,
							stream: null,
							offline: null
						}
					},
					origin
				)
			})
		);
		expect(profile).toMatchObject({
			'@type': 'ProfilePage',
			mainEntity: { '@type': 'Person', identifier: '1', name }
		});
		expect(trail['@type']).toBe('BreadcrumbList');
		expect(trail.itemListElement[2]).toMatchObject({
			name,
			position: 3,
			item: `${origin}/channel/twitch/ada`
		});
	});
});

describe('catalog entities', () => {
	it('links canonical, escaped list items directly to collections and sets', () => {
		const details = { origin, url: origin + '/emote/global', name: 'Global' };
		const list = collectionSchema([entry], { ...details, section: 'emote' });
		expect(list).toMatchObject({
			'@type': 'ItemList',
			numberOfItems: 1,
			itemListElement: [
				{
					'@type': 'ListItem',
					position: 1,
					url: `${origin}/emote/twitch/a%20b`,
					image: 'https://cdn.example/3x.webp'
				}
			]
		});
		const set = setSchema(
			{
				id: '1',
				name: 'Set',
				subtitle: null,
				provider: 'twitch',
				tags: [],
				owner,
				emotes: [entry],
				source: owner.source
			},
			details
		);
		expect(set).toMatchObject({ ...list, sameAs: owner.source });
		const badges = collectionSchema(
			[
				{
					id: 'vip',
					version: '1/42',
					title: 'VIP',
					provider: 'twitch',
					image,
					description: null
				}
			],
			{ ...details, section: 'badge' }
		);
		expect(badges.itemListElement).toMatchObject([{ url: `${origin}/badge/twitch/vip/1/42` }]);
	});

	const imagesOf = (html: string) =>
		[...html.matchAll(/property="og:image" content="([^"]+)"/g)].map(([, url]) => url);

	it('gives each site the preview it shows best', () => {
		const props = {
			title: 'Twitch emote: Wave by Ada',
			previewTitle: 'Twitch emote: Wave',
			description: '👤 Ada\n📅 2024-01-01',
			primaryImage: { url: 'https://cdn.example/3x.webp' },
			item: itemCard('/emote/twitch/1', { moving: true })
		};
		const html = head('/emote/twitch/1', props);
		expect(html).toContain('<title>Twitch emote: Wave by Ada | Chat Vault</title>');
		expect(html).toContain('property="og:title" content="Twitch emote: Wave"');
		expect(html).toContain('property="og:description" content="👤 Ada\n📅 2024-01-01"');
		expect(html).toContain('name="description" content="👤 Ada 📅 2024-01-01"');
		const still = `${origin}/og/card/emote/twitch/1.png`;
		const moving = `${origin}/og/card/emote/twitch/1.gif`;
		expect(imagesOf(html)).toEqual([moving, still]);
		// Search engines are told about the original
		expect(schemas(html)[1].primaryImageOfPage).toMatchObject({
			contentUrl: 'https://cdn.example/3x.webp'
		});
		expect(html).toContain(
			`name="twitter:image" content="${origin}/og/card/emote/twitch/1.png"`
		);
		expect(html).toContain('summary_large_image');
		expect(html).toContain(`href="${origin}/og/embed/emote/twitch/1.json?hl=en"`);

		// Every image of the page would end up in a gallery
		const discord = head('/emote/twitch/1', props, 200, 'moving');
		expect(imagesOf(discord)).toEqual([moving]);
		expect(discord).not.toContain('twitter:image');
		expect(discord).toContain('summary_large_image');

		expect(imagesOf(head('/emote/twitch/1', props, 200, 'still'))).toEqual([still]);

		const small = head('/emote/twitch/1', props, 200, 'small');
		expect(imagesOf(small)).toEqual([`${moving}?small`]);
		expect(small).toContain('property="og:image:width" content="300"');
		const shared = itemCard('/paint/7tv/1', { section: 'og', query: '?t=Ada', moving: true });
		expect(imagesOf(head('/paint/7tv/1', { item: shared }, 200, 'small'))).toEqual([
			`${origin}/og/paint/7tv/1.gif?t=Ada&amp;small`
		]);
		const quiet = { ...props, item: itemCard('/emote/twitch/1') };
		expect(imagesOf(head('/emote/twitch/1', quiet, 200, 'small'))).toEqual([still]);
	});

	it('converts only the previews that can not be shared as they are', () => {
		const emote = { ...entry, images: [image], approved: true } as unknown as Emote;
		expect(itemPreview(origin, 'emote', emote)).toMatchObject({
			url: 'https://cdn.example/3x.webp',
			nominal: true
		});
		expect(itemPreview(origin, 'emote', { ...emote, approved: false })).toMatchObject({
			url: `${origin}/og/emote/twitch/a%20b.png`,
			width: 256
		});

		const badge = {
			id: 'level',
			version: '45',
			name: 'Level 45',
			provider: 'kick',
			images: ['/images/badge/kick/level~45.svg']
		} as unknown as Badge;
		expect(itemPreview(origin, 'badge', badge)?.url).toBe(
			`${origin}/og/badge/kick/level/45.png`
		);
	});
});
