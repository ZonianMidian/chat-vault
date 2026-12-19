import type { ChannelData, Badges, Emotes, Badge, Emote, User, Set } from '#lib/types/common.ts';

import { resolveProvider, canonicalId } from '#lib/providers/index.ts';
import { getImageSizes, imageRules } from '#lib/utils/images.ts';
import { getChannelPath } from '#lib/utils/text.ts';

export type Schema = Record<string, unknown>;
export const SITE_NAME = 'Chat Vault';

export function toOpenGraphLocale(locale: string): string {
	const { language, region } = new Intl.Locale(locale).maximize();
	return `${language}_${region}`;
}

export interface Breadcrumb {
	name: string;
	path?: string;
}

export type PageType =
	'WebPage' | 'ItemPage' | 'ProfilePage' | 'CollectionPage' | 'SearchResultsPage';

export interface PageImage {
	url: string;
	width?: number | null;
	height?: number | null;
	caption?: string | null;
	blur?: boolean;
}

function toIsoDate(value: Date | string | null | undefined): string | undefined {
	if (!value) return undefined;

	const date = new Date(value);
	return isNaN(date.valueOf()) ? undefined : date.toISOString();
}

export const absolute = (origin: string, url: string): string =>
	url.startsWith('//') ? `https:${url}` : url.startsWith('/') ? `${origin}${url}` : url;

const IMAGE_PROXY = 'https://wsrv.nl/';
const PREVIEW_BLUR = 12;

export function socialImage({ blur, ...image }: PageImage) {
	const format = image.url.split(/[?#]/)[0].match(/\.(png|webp|gif|jpe?g)$/i)?.[1];
	if (format && image.width && image.height && !blur) {
		return { ...image, type: `image/${format.toLowerCase().replace('jpg', 'jpeg')}` };
	}

	const output = blur ? 'webp' : 'png';
	const params = new URLSearchParams({
		url: image.url,
		w: '256',
		h: '256',
		fit: 'contain',
		output
	});
	if (blur) {
		params.set('n', '-1');
		params.set('blur', String(PREVIEW_BLUR));
	}

	return {
		...image,
		url: `${IMAGE_PROXY}?${params}`,
		width: 256,
		height: 256,
		type: `image/${output}`
	};
}

function clean(schema: Schema): Schema {
	return Object.fromEntries(
		Object.entries(schema).filter(
			([, value]) =>
				value !== undefined &&
				value !== null &&
				value !== '' &&
				!(Array.isArray(value) && value.length === 0)
		)
	);
}

const unique = (values: (string | null | undefined)[]): string[] => [
	...new Set(values.filter((value): value is string => !!value))
];

export function toJsonLd(schema: Schema | Schema[]): string {
	const json = JSON.stringify(schema).replace(/</g, '\\u003c');

	return `<script type="application/ld+json">${json}</script>`;
}

const pixels = (value?: number | null) =>
	value ? { '@type': 'QuantitativeValue', value, unitText: 'px' } : undefined;

function imageObject(origin: string, page: PageImage): Schema {
	const image = page.blur ? { ...socialImage(page), caption: page.caption } : page;

	return clean({
		'@type': 'ImageObject',
		name: image.caption,
		contentUrl: absolute(origin, image.url),
		width: pixels(image.width),
		height: pixels(image.height),
		caption: image.caption
	});
}

function person(origin: string, user: User | null | undefined): Schema | undefined {
	if (!user?.username) return undefined;

	return clean({
		'@type': 'Person',
		name: user.username,
		image: user.avatar ? absolute(origin, user.avatar) : undefined,
		url: `${origin}${getChannelPath(user)}`,
		sameAs: user.source
	});
}

const CONTEXT = 'https://schema.org';

export interface SiteSearch {
	name: string;
	path: string;
}

export function websiteSchema(
	origin: string,
	description: string,
	locale: string,
	searches: SiteSearch[]
): Schema {
	return {
		'@context': CONTEXT,
		'@type': 'WebSite',
		'@id': `${origin}/#website`,
		name: SITE_NAME,
		url: `${origin}/`,
		description,
		inLanguage: locale,
		potentialAction: searches.map((search) => ({
			'@type': 'SearchAction',
			name: search.name,
			target: {
				'@type': 'EntryPoint',
				name: search.name,
				urlTemplate: `${origin}${search.path}?q={search_term_string}`
			},
			'query-input': 'required name=search_term_string'
		}))
	};
}

export function applicationSchema(origin: string, description: string, locale: string): Schema {
	return {
		'@type': 'WebApplication',
		name: SITE_NAME,
		url: `${origin}/`,
		description,
		inLanguage: locale,
		applicationCategory: 'EntertainmentApplication',
		operatingSystem: 'Web',
		isAccessibleForFree: true
	};
}

export function breadcrumbSchema(origin: string, url: string, crumbs: Breadcrumb[]): Schema {
	const list: Breadcrumb[] = [{ name: SITE_NAME, path: '/' }, ...crumbs];

	return {
		'@context': CONTEXT,
		'@type': 'BreadcrumbList',
		name: list.map((crumb) => crumb.name).join(' › '),
		itemListElement: list.map((crumb, i, list) =>
			clean({
				'@type': 'ListItem',
				position: i + 1,
				name: crumb.name,
				item: crumb.path
					? `${origin}${crumb.path}`
					: i === list.length - 1
						? url
						: undefined
			})
		)
	};
}

export interface PageDetails {
	origin: string;
	url: string;
	locale: string;
	type: PageType;
	title: string;
	name: string;
	description: string;
	image: PageImage;
	source?: string | null;
	datePublished?: Date | string | null;
	dateModified?: Date | string | null;
	mainEntity?: Schema | null;
}

export function webPageSchema(details: PageDetails): Schema {
	const { mainEntity } = details;

	const type = details.type === 'ProfilePage' && !mainEntity ? 'WebPage' : details.type;
	const isProfile = type === 'ProfilePage';

	return clean({
		'@context': CONTEXT,
		'@type': type === 'SearchResultsPage' ? ['CollectionPage', type] : type,
		'@id': details.url,
		url: details.url,
		name: details.title,
		headline: details.name,
		description: details.description,
		inLanguage: details.locale,
		isPartOf: { '@id': `${details.origin}/#website` },
		primaryImageOfPage: imageObject(details.origin, details.image),
		mainEntity,
		isBasedOn: details.source,
		dateCreated: isProfile ? toIsoDate(details.datePublished) : undefined,
		datePublished: isProfile ? undefined : toIsoDate(details.datePublished),
		dateModified: toIsoDate(details.dateModified)
	});
}

export function largestImage(
	origin: string,
	kind: 'emote' | 'badge',
	item: { images: string[]; provider: string; name: string }
): PageImage | null {
	const index = item.images.length - 1;
	const source = item.images[index];
	if (!source) return null;

	const sizes = getImageSizes(kind, item.provider);
	const size = sizes[Math.min(index, sizes.length - 1)];

	return {
		url: absolute(origin, source),
		width: size?.width,
		height: size?.height,
		caption: item.name
	};
}

interface ImageDetails {
	origin: string;
	url: string;
	description: string;
	credit: string;
	createdAt?: Date | string | null;
}

function imageEntity(
	kind: 'emote' | 'badge',
	item: Emote | Badge,
	details: ImageDetails,
	extra: Schema
): Schema {
	const { origin } = details;
	const largest = largestImage(origin, kind, item);
	const smallest = item.images[0];

	return clean({
		'@type': 'ImageObject',
		name: item.name,
		caption: item.name,
		description: details.description,
		url: details.url,
		contentUrl: largest?.url,
		width: pixels(largest?.width),
		height: pixels(largest?.height),
		thumbnailUrl: smallest ? absolute(origin, smallest) : undefined,
		representativeOfPage: true,
		creditText: details.credit,
		datePublished: toIsoDate(details.createdAt),
		sameAs: item.source,
		...extra
	});
}

interface EmoteDetails extends ImageDetails {
	setName?: string | null;
	usageName?: string | null;
}

export function emoteSchema(emote: Emote, details: EmoteDetails): Schema {
	const { origin } = details;

	return imageEntity('emote', emote, details, {
		creator: person(origin, emote.artist ?? emote.owner),
		copyrightHolder: person(origin, emote.owner),
		keywords: unique([emote.name, ...emote.tags]).join(', '),
		isPartOf: emote.setId
			? clean({
					'@type': 'Collection',
					name: details.setName,
					url: `${origin}/set/${emote.provider}/${emote.setId}`
				})
			: undefined,
		interactionStatistic: emote.channels.total
			? {
					'@type': 'InteractionCounter',
					name: details.usageName ?? undefined,
					interactionType: { '@type': 'UseAction' },
					userInteractionCount: emote.channels.total
				}
			: undefined
	});
}

export function badgeSchema(badge: Badge, details: ImageDetails): Schema {
	const owner = person(details.origin, badge.owner);
	const sizes = getImageSizes('badge', badge.provider);
	const thumbnail = imageRules(badge.provider).fixedSize?.includes('badge')
		? badge.images
				.slice(0, -1)
				.map((url, index) => imageObject(details.origin, { url, ...sizes[index] }))
		: undefined;

	return imageEntity('badge', badge, details, {
		creator: owner,
		copyrightHolder: owner,
		thumbnail
	});
}

export function channelSchema(
	channel: ChannelData,
	origin: string,
	followersName?: string | null
): Schema {
	const { user } = channel;

	return clean({
		'@type': 'Person',
		name: user.username,
		alternateName:
			user.slug && user.slug.toLowerCase() !== user.username.toLowerCase()
				? user.slug
				: undefined,
		identifier: user.id,
		description: user.bio,
		image: absolute(origin, user.images.avatar),
		url: channel.source,
		sameAs: unique([channel.source, ...user.socials.map((social) => social.url)]),
		interactionStatistic:
			typeof user.followers === 'number'
				? {
						'@type': 'InteractionCounter',
						name: followersName ?? undefined,
						interactionType: { '@type': 'FollowAction' },
						userInteractionCount: user.followers
					}
				: undefined
	});
}

interface ListDetails {
	origin: string;
	url: string;
	name: string;
	description?: string | null;
	section: 'emote' | 'badge';
}

export function itemPath(section: ListDetails['section'], item: Emotes | Badges): string {
	const provider = resolveProvider(item.provider);
	const id = section === 'emote' && provider ? canonicalId(provider, item.id) : item.id;
	const version = 'version' in item && item.version ? item.version.split('/') : [];
	return (
		'/' + [section, provider ?? item.provider, id, ...version].map(encodeURIComponent).join('/')
	);
}

function itemList(details: Omit<ListDetails, 'section'>, entries: Schema[]): Schema {
	return {
		'@type': 'ItemList',
		name: details.name,
		url: details.url,
		numberOfItems: entries.length,
		itemListElement: entries.map((entry, i) => ({
			'@type': 'ListItem',
			position: i + 1,
			...entry
		}))
	};
}

export function collectionSchema(items: (Emotes | Badges)[], details: ListDetails): Schema {
	return itemList(
		details,
		items.map((item) => ({
			name: 'title' in item ? item.title : item.name,
			image: absolute(details.origin, item.image),
			url: details.origin + itemPath(details.section, item)
		}))
	);
}

export function channelListSchema(channels: User[], details: Omit<ListDetails, 'section'>): Schema {
	return itemList(
		details,
		channels.map((channel) =>
			clean({
				name: channel.username,
				image: channel.avatar ? absolute(details.origin, channel.avatar) : undefined,
				url: details.origin + getChannelPath(channel)
			})
		)
	);
}

export function setSchema(set: Set, details: Omit<ListDetails, 'section'>): Schema {
	return {
		...collectionSchema(set.emotes, { ...details, section: 'emote' }),
		sameAs: set.source
	};
}
