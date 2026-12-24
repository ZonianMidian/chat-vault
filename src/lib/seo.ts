import type {
	ChannelData,
	Badges,
	Emotes,
	Badge,
	Emote,
	Paint,
	User,
	Set
} from '#lib/types/common.ts';

import { resolveProvider, canonicalId, getProvider } from '#lib/providers/index.ts';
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
	/** The size is the usual one of the provider, wide emotes have another */
	nominal?: boolean;
}

function toIsoDate(value: Date | string | null | undefined): string | undefined {
	if (!value) return undefined;

	const date = new Date(value);
	return isNaN(date.valueOf()) ? undefined : date.toISOString();
}

export const absolute = (origin: string, url: string): string =>
	url.startsWith('//') ? `https:${url}` : url.startsWith('/') ? `${origin}${url}` : url;

/** Cards accepted by the site that shows a link */
export type LinkPreview = 'moving' | 'small' | 'still';

/** Images drawn by this site, for pages without one of their own */
export const CARD = { width: 1200, height: 630 };
export const MOVING_CARD = { width: 800, height: 420 };
/**
 * For Chatterino, which drops images over 20 MB once decoded, all frames included. Its API forwards
 * files up to 300 px per side as they are, and only shrinks bigger ones to 300 px of height
 */
export const SMALL_CARD = { width: 300, height: 158 };
export const SMALL_PARAM = 'small';
const CONVERTED = { width: 256, height: 256 };

export const cardImage = (name: string): PageImage => ({ url: `/og/${name}.png`, ...CARD });

export const movingCard = (name: string): PageImage => ({
	url: `/og/${name}.gif`,
	...MOVING_CARD
});

export const smallCard = (moving: PageImage): PageImage => ({
	...moving,
	url: `${moving.url}${moving.url.includes('?') ? '&' : '?'}${SMALL_PARAM}`,
	...SMALL_CARD
});

export interface ItemCard {
	card: PageImage;
	/** Animated version */
	moving: PageImage | null;
	/** Path of the layout Discord shows instead of the usual preview */
	embed: string;
	/** What a shared link adds to the page, with its `?` */
	query: string;
}

/** `section` draws the cards, `moving` tells if there is something to animate */
export const itemCard = (
	path: string,
	{ section = 'og/card', query = '', moving = false } = {}
): ItemCard => ({
	card: { url: `/${section}${path}.png${query}`, ...CARD },
	moving: moving ? { url: `/${section}${path}.gif${query}`, ...MOVING_CARD } : null,
	embed: `/og/embed${path}.json${query}`,
	query
});

const imageType = (url: string): string | undefined => {
	const format = url.split(/[?#]/)[0].match(/\.(png|webp|gif|jpe?g)$/i)?.[1];
	return format && `image/${format.toLowerCase().replace('jpg', 'jpeg')}`;
};

/** What link previews are told about an image. They read the file for whatever is missing */
export function socialImage({ nominal, width, height, ...image }: PageImage) {
	return { ...image, type: imageType(image.url), ...(!nominal && { width, height }) };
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

function imageObject(origin: string, image: PageImage): Schema {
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

/** Who hosts an item */
function publisher(provider: string): Schema | undefined {
	const meta = getProvider(provider);
	return meta ? { '@type': 'Organization', name: meta.name, url: meta.website } : undefined;
}

const usage = (count: number | null | undefined, name?: string | null): Schema | undefined =>
	count
		? {
				'@type': 'InteractionCounter',
				...(name && { name }),
				interactionType: { '@type': 'UseAction' },
				userInteractionCount: count
			}
		: undefined;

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
	keywords?: string[] | null;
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
		keywords: details.keywords ? unique(details.keywords).join(', ') : undefined,
		dateCreated: isProfile ? toIsoDate(details.datePublished) : undefined,
		datePublished: isProfile ? undefined : toIsoDate(details.datePublished),
		dateModified: toIsoDate(details.dateModified)
	});
}

function largestImage(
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
		caption: item.name,
		nominal: true
	};
}

/**
 * Image of an item in link previews: the original file, or a PNG made by this site when it is an
 * SVG, which chats don't show, or has to be blurred because nobody approved it
 */
export function itemPreview(
	origin: string,
	kind: 'emote' | 'badge',
	item: Emote | Badge
): PageImage | null {
	const largest = largestImage(origin, kind, item);
	const hidden = 'approved' in item && item.approved === false;
	if (!largest || (!hidden && !/\.svg$/i.test(largest.url))) return largest;

	return {
		url: `${origin}/og${itemPath(kind, item)}.png`,
		...CONVERTED,
		caption: item.name
	};
}

interface ImageDetails {
	origin: string;
	url: string;
	description: string;
	credit: string;
	/** How people get it */
	access?: string | null;
	/** Meaning of the number of uses */
	usageName?: string | null;
	createdAt?: Date | string | null;
	deletedAt?: Date | string | null;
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
		encodingFormat: largest ? imageType(largest.url) : undefined,
		creditText: details.credit,
		publisher: publisher(item.provider),
		conditionsOfAccess: details.access,
		datePublished: toIsoDate(details.createdAt),
		expires: toIsoDate(details.deletedAt),
		sameAs: item.source,
		...extra
	});
}

interface EmoteDetails extends ImageDetails {
	setName?: string | null;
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
		interactionStatistic: usage(emote.channels.total, details.usageName)
	});
}

export function badgeSchema(badge: Badge, details: ImageDetails): Schema {
	const owner = person(details.origin, badge.owner);
	const artists = badge.artists?.flatMap((user) => person(details.origin, user) ?? []);
	const sizes = getImageSizes('badge', badge.provider);
	const thumbnail = imageRules(badge.provider).fixedSize?.includes('badge')
		? badge.images
				.slice(0, -1)
				.map((url, index) => imageObject(details.origin, { url, ...sizes[index] }))
		: undefined;

	return imageEntity('badge', badge, details, {
		creator: artists?.length ? artists : owner,
		copyrightHolder: owner,
		keywords: unique([badge.name, ...(badge.tags ?? [])]).join(', '),
		interactionStatistic: usage(badge.uses, details.usageName),
		thumbnail
	});
}

interface PaintDetails extends Pick<ImageDetails, 'description' | 'usageName' | 'origin' | 'url'> {
	image: PageImage;
}

export function paintSchema(paint: Paint, details: PaintDetails): Schema {
	const { origin } = details;
	const [creator, ...contributors] = [paint.owner, ...(paint.artists ?? [])].flatMap(
		(user) => person(origin, user) ?? []
	);

	return clean({
		'@type': 'CreativeWork',
		name: paint.name,
		description: details.description,
		url: details.url,
		image: imageObject(origin, details.image),
		creator,
		contributor: contributors,
		publisher: publisher(paint.provider),
		keywords: unique([paint.name, ...(paint.tags ?? [])]).join(', '),
		datePublished: toIsoDate(paint.createdAt),
		interactionStatistic: usage(paint.uses, details.usageName)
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

export function itemPath(
	section: ListDetails['section'],
	item: { id: string; provider: string; version?: string }
): string {
	const provider = resolveProvider(item.provider);
	const id = section === 'emote' && provider ? canonicalId(provider, item.id) : item.id;
	const version = item.version ? item.version.split('/') : [];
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
		...(details.description && { description: details.description }),
		sameAs: set.source
	};
}
