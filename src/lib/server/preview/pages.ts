import {
	type SharedImage,
	type CardFormat,
	INCOMPLETE_AGE,
	previewImages,
	previewPaints,
	previewSearch,
	previewEmotes,
	previewImage,
	previewPaint,
	previewSite,
	previewItem,
	accentFor
} from './index';
import { fetchAllGlobalPaints, resolvePaint, fetchPaint } from '../paints/fetchPaints';
import { type SearchEmote, searchProviders } from '#lib/emotes/search.ts';
import { type TopEmotes, getTopEmotes } from '../sources/lurkology';
import { resolveBadge, fetchBadge } from '../badges/fetchBadge';
import { resolveEmote, fetchEmote } from '../emotes/fetchEmote';
import { fetchAllSpecialEmotes } from '../emotes/fetchSpecials';
import { fetchAllGlobalBadges } from '../badges/fetchGlobals';
import { fetchAllGlobalEmotes } from '../emotes/fetchGlobals';
import { type ItemKind, type Item, loadItem } from './items';
import { searchChannels } from '../channels/searchChannel';
import { channelPlatforms } from '#lib/channels/search.ts';
import { setTimeout as wait } from 'node:timers/promises';
import { type EmbedImages, writeEmbed } from './embed';
import { cleanPaintText } from '#lib/utils/paints.ts';
import { seededSample, sampleEach } from '../sample';
import { defaultLocale } from '#lib/i18n/index.ts';
import { parseColor } from '#lib/utils/color.ts';
import { createTranslator } from '../i18n';
import { SMALL_PARAM } from '#lib/seo.ts';
import { type Translator } from '../i18n';
import { interleave } from '../search';
import { RequestError } from '../http';
import { drawable } from './card';
import { log } from '../logger';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const IMAGES = 10;
const PAINTS = 8;
/** Longer names leave less room for the others */
const MAX_NAME = 14;

const EXAMPLES = 7;

export const sections = [
	'site',
	'emote-global',
	'emote-special',
	'badge-global',
	'paint-global',
	'emote-search',
	'channel-search'
] as const;
type Section = (typeof sections)[number];

/** The address of a small card is made by `smallCard` */
export const cardFormat = (type: string, query: URLSearchParams): CardFormat =>
	type !== 'gif' ? 'still' : query.has(SMALL_PARAM) ? 'small' : 'moving';

/** Badges stored in this site are left out, the cards have enough without them */
const isRemote = ({ image }: { image: string }): boolean => /^https:/.test(image);

/** ms to wait for what people look at now, the sites that show a link give up early */
const TRENDS_DEADLINE = 3000;

/** What people look at now. A source that is late still finishes, for the next preview */
async function trends(search: Promise<SharedImage[]>): Promise<SharedImage[]> {
	const examples = await Promise.race([
		search,
		wait(TRENDS_DEADLINE, null, { ref: false }).then(() => {
			throw new Error(`No answer in ${TRENDS_DEADLINE}ms`);
		})
	]);
	const shown = examples.filter(isRemote).slice(0, EXAMPLES);
	if (!shown.length) throw new Error('There are none');
	return shown;
}

const logTrends = (err: unknown): void => log.warn('Preview', 'Could not get the trends', err);

/** With the logo of the provider, for images of several */
const withLogo = ({ image, provider }: { image: string; provider: string }): SharedImage => ({
	image,
	badge: provider
});

/** The most used of each provider in turns, a single one would fill the card */
function popularEmotes({ byProvider }: Pick<TopEmotes, 'byProvider'>): SearchEmote[] {
	const emotes = interleave(searchProviders.map((provider) => byProvider[provider] ?? []));

	// Providers have many copies of the same emote
	const names = emotes.map(({ name }) => name.toLowerCase());
	return emotes.filter((_, i) => names.indexOf(names[i]) === i);
}

/** Seconds until the next hour or day, when the selection changes */
const untilNext = (period: number): number => Math.ceil((period - (Date.now() % period)) / 1000);

/** A different selection of items every day */
export async function sectionCard(section: Section, format: CardFormat): Promise<Response> {
	const key = `${section}:${Math.floor(Date.now() / DAY)}`;
	// The still and the moving card show the same items, and expire at once
	const pick = seededSample(key);
	const today = { format, maxAge: untilNext(DAY) };

	switch (section) {
		case 'emote-global':
		case 'emote-special': {
			const emotes = await (section === 'emote-global'
				? fetchAllGlobalEmotes()
				: fetchAllSpecialEmotes());
			return previewImages(
				key,
				sampleEach(emotes.filter(isRemote), IMAGES, pick).map(withLogo),
				today
			);
		}
		case 'badge-global': {
			const badges = await fetchAllGlobalBadges(createTranslator(defaultLocale));
			return previewImages(
				key,
				sampleEach(badges.filter(isRemote), IMAGES, pick).map(withLogo),
				today
			);
		}
		case 'paint-global': {
			const paints = (await fetchAllGlobalPaints()).filter(
				({ title }) => title.length <= MAX_NAME && drawable(title) === title
			);
			// Few are animated, chance alone would often leave them out
			const some = (moves: boolean) =>
				sampleEach(
					paints.filter(({ animated }) => !!animated === moves),
					PAINTS / 2,
					pick
				);
			return previewPaints(
				key,
				pick([...some(true), ...some(false)], PAINTS).map(({ title, style, provider }) => ({
					name: title,
					style,
					provider
				})),
				today
			);
		}
		case 'emote-search':
			return previewSearch(
				`emotes:${Math.floor(Date.now() / HOUR)}`,
				() => trends(getTopEmotes().then((top) => popularEmotes(top).map(withLogo))),
				{ providers: searchProviders, round: false, format, maxAge: untilNext(HOUR) }
			).catch((err) => {
				logTrends(err);
				return previewSite(INCOMPLETE_AGE);
			});
		case 'channel-search':
			return previewSearch(
				`channels:${Math.floor(Date.now() / HOUR)}`,
				() =>
					trends(
						searchChannels().then(({ channels }) =>
							channels.flatMap(({ avatar, platform }) =>
								avatar ? [{ image: avatar, badge: platform }] : []
							)
						)
					).catch((err) => {
						logTrends(err);
						return [];
					}),
				{
					providers: channelPlatforms,
					round: true,
					format: 'still',
					maxAge: untilNext(HOUR)
				}
			);
		case 'site':
			return previewSite();
	}
}

export async function paintCard(
	provider: string,
	id: string,
	query: URLSearchParams,
	format: CardFormat
): Promise<Response> {
	return previewPaint(await fetchPaint(resolvePaint(provider, id)), {
		text: cleanPaintText(query.get('t')),
		color: parseColor(query.get('c')),
		format
	});
}

const largest = (images: string[]): string => {
	const image = images.at(-1);
	if (!image) throw new RequestError(404, 'status.404');
	return image.startsWith('//') ? `https:${image}` : image;
};

export async function emoteCard(provider: string, id: string): Promise<Response> {
	const emote = await fetchEmote(resolveEmote(provider, id));
	return previewImage(largest(emote.images), emote.approved === false);
}

export async function badgeCard(provider: string, id: string): Promise<Response> {
	const i18n = createTranslator(defaultLocale);
	const badge = await fetchBadge(resolveBadge(provider, id), i18n);
	return previewImage(largest(badge.images));
}

type Ref = [kind: ItemKind, provider: string, id: string];

const load = ([kind, provider, id]: Ref): Promise<Item> =>
	loadItem(kind, provider, id, createTranslator(defaultLocale));

export const itemCard = async (format: CardFormat, ...ref: Ref): Promise<Response> =>
	previewItem(await load(ref), format);

/** How many fit in a row */
const ROW_EMOTES = 6;

/** Some emotes of a channel or a set, without a name or facts */
export async function emotesRow(
	moving: boolean,
	kind: 'channel' | 'set',
	provider: string,
	id: string
): Promise<Response> {
	const { images } = await load([kind, provider, id]);
	return previewEmotes(images.slice(0, ROW_EMOTES), moving);
}

function embedImages(item: Item, query: string): EmbedImages {
	const { kind, path, image, animated, images } = item;
	const type = animated ? 'gif' : 'png';

	switch (kind) {
		case 'paint':
			return {
				thumbnail: null,
				picture: `/og${path}.${type}${query}`
			};
		case 'channel':
		case 'set':
			return { thumbnail: image, picture: images.length ? `/og${path}.${type}` : null };
		default:
			return {
				// Discord does not show SVG files
				thumbnail: image && /\.svg$/.test(image) ? `/og${path}.png` : image,
				picture: null
			};
	}
}

/** Layout of the preview on Discord. The query has the text and color of a shared paint */
export async function itemEmbed(
	[kind, provider, id]: Ref,
	{ i18n, origin, query }: { i18n: Translator; origin: string; query: URLSearchParams }
): Promise<string> {
	const item = await loadItem(kind, provider, id, i18n);
	const color = parseColor(query.get('c'));
	const text = cleanPaintText(query.get('t'));
	const shared = new URLSearchParams({
		...(text && { t: text }),
		...(color && { c: color.slice(1) })
	});
	const search = kind === 'paint' && shared.size ? `?${shared}` : '';

	return writeEmbed({ ...item, path: item.path + search }, embedImages(item, search), {
		origin,
		accent: await accentFor(item)
	});
}
