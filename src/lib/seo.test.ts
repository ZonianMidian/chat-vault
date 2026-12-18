import type { Emotes, User } from '#lib/types/common.ts';
import type { ComponentProps } from 'svelte';

import {
	collectionSchema,
	channelSchema,
	badgeSchema,
	emoteSchema,
	socialImage,
	setSchema,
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

function head(path: string, props: ComponentProps<typeof Seo> = {}, status = 200) {
	Object.assign(page, {
		url: new URL(path, origin),
		data: { locale: 'en', locales: [{ code: 'en' }, { code: 'pt-BR' }], theme: null },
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
	it('connects the home page and application to the searchable website', () => {
		const html = head('/?ref=tracking');
		const [site, home] = schemas(html);
		expect(site).toMatchObject({ '@context': 'https://schema.org', '@type': 'WebSite' });
		expect(site.potentialAction[0]).toMatchObject({
			'@type': 'SearchAction',
			target: { urlTemplate: `${origin}/emote/search?q={search_term_string}` }
		});
		expect(home).toMatchObject({
			isPartOf: { '@id': site['@id'] },
			mainEntity: { '@type': 'WebApplication', isAccessibleForFree: true }
		});
		expect(html).toContain(`rel="canonical" href="${origin}/"`);
		expect(html).toContain('property="og:locale" content="en_US"');
		expect(html).toContain('property="og:locale:alternate" content="pt_BR"');
		expect(html).not.toContain('hreflang');
		expect(html).toContain('property="og:image:type" content="image/png"');
		expect(html).toContain('property="og:image:width" content="512"');
		expect(html).toContain('#1e1e2e');
		expect(html).toContain('#eff1f5');
	});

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

	it('keeps meaningful search parameters and exposes a channel list for crawlers', () => {
		const path = '/channel/search?q=Ada';
		const html = head(path, {
			path,
			noindex: true,
			pageType: 'SearchResultsPage',
			channels: [owner]
		});
		expect(html).toContain('noindex, follow');
		expect(html).toContain(`rel="canonical" href="${origin}${path}"`);
		expect(schemas(html)[1]).toMatchObject({
			'@type': ['CollectionPage', 'SearchResultsPage'],
			mainEntity: {
				'@type': 'ItemList',
				itemListElement: [{ position: 1, url: `${origin}/channel/twitch/ada` }]
			}
		});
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

	it('credits image creators and omits invalid publication dates', () => {
		const details = {
			origin,
			url: origin + '/emote/twitch/1',
			description: 'Wave',
			credit: 'Twitch',
			createdAt: 'invalid'
		};
		const item = {
			...entry,
			provider: 'twitch',
			images: ['/1.png', '/2.png', image],
			owner,
			source: null,
			createdAt: null,
			type: null,
			global: true
		};
		const emote = emoteSchema(
			{
				...item,
				tags: [],
				channels: { total: 1, list: [] },
				artist: null,
				approved: true,
				public: true,
				animated: false,
				deleted: false
			},
			details
		);
		expect(emote).toMatchObject({
			'@type': 'ImageObject',
			contentUrl: 'https://cdn.example/3x.webp',
			creator: { '@type': 'Person', name: 'Ada' },
			width: { '@type': 'QuantitativeValue', value: 112, unitText: 'px' }
		});
		expect(emote).not.toHaveProperty('datePublished');
		const badge = {
			...item,
			setId: null,
			version: '1',
			description: null,
			related: { total: 0, list: [] }
		};
		expect(badgeSchema(badge, { ...details, createdAt: '2025-01-01' })).toMatchObject({
			'@type': 'ImageObject',
			datePublished: '2025-01-01T00:00:00.000Z',
			creditText: 'Twitch'
		});
	});

	it('uses a fixed-size social preview when an avatar has no dimensions', () => {
		const preview = socialImage({ url: 'https://cdn.example/avatar?a=1&b=2' });
		expect(preview).toMatchObject({ width: 256, height: 256, type: 'image/png' });
		expect(new URL(preview.url).searchParams.has('n')).toBe(false);
		expect(new URL(preview.url).searchParams.get('url')).toBe(
			'https://cdn.example/avatar?a=1&b=2'
		);
	});

	it('blurs the social preview of unapproved emotes, even when it could be shared as is', () => {
		const image = { url: 'https://cdn.example/4x.webp', width: 128, height: 128 };
		expect(socialImage(image).url).toBe(image.url);

		const blurred = socialImage({ ...image, blur: true });
		const params = new URL(blurred.url).searchParams;
		expect(params.get('blur')).toBe('12');
		expect(params.get('n')).toBe('-1');
		expect(blurred).toMatchObject({ width: 256, height: 256, type: 'image/webp' });
		expect(blurred).not.toHaveProperty('blur');
	});
});
