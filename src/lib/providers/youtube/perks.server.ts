import type { Badges, Emotes, User } from '#lib/types/common.ts';
import type { CachePolicy } from '#lib/server/cache.ts';
import type { Translator } from '#lib/server/i18n.ts';
import type { BadgeSample } from './samples.server';
import type { StreamLookup } from './stream.server';
import type { ChannelPage } from './profile.server';
import type { Video } from './videos.server';

import {
	COMMENT_VIDEOS,
	emoteImage,
	badgeImage,
	imageId,
	largest,
	HOUR,
	DAY
} from './shared.server';
import { sessionHeaders, innertube, descend } from './innertube.server';
import { storeAll, cached, peek } from '#lib/server/cache.ts';
import { readComments, sampleChats } from './samples.server';
import { findStream, noStream } from './stream.server';
import { stringAt, field, list } from './json.server';
import { listUploads, aired } from './videos.server';
import { loadChannelPage } from './profile.server';
import { log } from '#lib/server/logger.ts';

/*
 * YouTube has no API for member emojis and badges, so they are sampled from the comment emoji
 * picker and from live and past chats. With `youtube.cookie`, the membership offer lists every
 * badge in order.
 */

interface PerkEmote {
	id: string;
	name: string;
}

interface PerkBadge {
	id: string;
	months: number;
}

export interface Perks {
	channel: User;
	emotes: PerkEmote[];
	badges: PerkBadge[];
	complete: boolean;
}

const perksPolicy: CachePolicy = { ttl: HOUR, retention: 7 * DAY, allowEmpty: true };

const OWNER_TTL = 30 * DAY;

const perksKey = (channelId: string): string => `youtube:perks:${channelId}`;

const ownerKey = (itemId: string): string => `youtube:owner:${itemId}`;

export function toEmotes(emojis: unknown[], ownerId: string): PerkEmote[] {
	const emotes = new Map<string, PerkEmote>();

	for (const emoji of emojis) {
		if (!stringAt(emoji, 'emojiId')?.startsWith(`${ownerId}/`)) {
			continue;
		}

		const id = imageId(largest(field(emoji, 'image.thumbnails')) ?? '');
		const term = stringAt(emoji, 'searchTerms.0');
		const name = stringAt(emoji, 'shortcuts.0') ?? (term && `:${term}:`);
		if (!id || !name || emotes.has(id)) continue;

		emotes.set(id, { id, name });
	}

	return [...emotes.values()];
}

function membershipMonths(label: string): number {
	const amount = (unit: string): number =>
		Number(label.match(new RegExp(`(\\d+)\\s*${unit}`, 'i'))?.[1] ?? 0);

	return amount('year') * 12 + amount('month');
}

/** Months of the badge a member wears: 0, 1, 2, 6, 12, 24... */
function badgeTier(months: number): number {
	if (months >= 12) return months - (months % 12);
	return months >= 6 ? 6 : Math.min(months, 2);
}

const byMonths = (a: PerkBadge, b: PerkBadge): number => a.months - b.months;

function toBadges(samples: BadgeSample[]): PerkBadge[] {
	const badges = new Map<string, number>();

	for (const [label, url] of samples) {
		const id = imageId(url);
		if (!id) continue;

		const months = badgeTier(membershipMonths(label));
		badges.set(id, Math.min(months, badges.get(id) ?? Infinity));
	}

	return [...badges].map(([id, months]) => ({ id, months })).sort(byMonths);
}

/** A new image on a known tier replaces the old badge */
function mergeBadges(known: PerkBadge[], seen: PerkBadge[]): PerkBadge[] {
	const badges = new Map(known.map((badge) => [badge.id, badge.months]));

	for (const { id, months } of seen) {
		const before = badges.get(id);

		if (before === undefined) {
			for (const [other, value] of badges) {
				if (value === months) badges.delete(other);
			}
		}

		badges.set(id, Math.min(months, before ?? Infinity));
	}

	return [...badges].map(([id, months]) => ({ id, months })).sort(byMonths);
}

/** Months for each position in the offer: 0, 1, 2, 6, then every 12 */
const badgePoint = (position: number): number =>
	position < 4 ? [0, 1, 2, 6][position] : 12 * (position - 3);

/** A full ladder, an offer this long maps to `badgePoint` exactly */
const ALL_BADGES = 9;

/** Shorter offers skip tiers, badges seen in chat anchor the rest */
function placeBadges(offered: string[], seen: PerkBadge[]): PerkBadge[] {
	const months = new Map(seen.map((badge) => [badge.id, badge.months]));
	const exact = offered.length >= ALL_BADGES;
	let position = 0;

	return offered.map((id) => {
		const known = exact ? undefined : months.get(id);

		while (known !== undefined && badgePoint(position) < known) position++;

		return { id, months: badgePoint(position++) };
	});
}

async function fetchOfferedBadges(channelId: string): Promise<string[] | null> {
	const source = '[YouTube] Memberships';
	const session = sessionHeaders();
	if (!session) return null;

	try {
		const page = await innertube(
			source,
			'browse',
			{ browseId: channelId },
			{ headers: session }
		);

		if (field(page, 'responseContext.mainAppWebResponseContext.loggedOut')) {
			log.warn('YouTube', 'The session of `youtube.cookie` is no longer signed in');
			return null;
		}

		const [offer] = descend(page, 'ypcGetOffersEndpoint');
		if (typeof offer?.params !== 'string') return null;

		const offers = await innertube(
			source,
			'ypc/get_offers',
			{ itemParams: offer.params },
			{ headers: session }
		);

		for (const perk of descend(offers, 'sponsorshipsPerkRenderer')) {
			const images = list(perk, 'images');
			const labels = images.map((item) =>
				stringAt(item, 'accessibility.accessibilityData.label')
			);

			if (!/badge/i.test(labels[0] ?? '') || labels.some((label) => label !== labels[0])) {
				continue;
			}

			const ids = images.flatMap((item): string[] => {
				const id = imageId(largest(field(item, 'thumbnails')) ?? '');
				return id ? [id] : [];
			});

			return [...new Set(ids)];
		}

		log.warn('YouTube', `The membership offer of ${channelId} lists no badges`);
		return null;
	} catch (err) {
		log.warn('YouTube', `Could not get the membership offer of ${channelId}`, err);
		return null;
	}
}

async function loadPerks(
	channelId: string,
	page: Promise<ChannelPage>,
	lookup: Promise<StreamLookup>,
	uploads: Promise<Video[]>
): Promise<Perks> {
	const offered = fetchOfferedBadges(channelId);

	const comments = Promise.all([uploads, lookup]).then(([videos, { past }]) =>
		Promise.all([...aired(videos), ...past].slice(0, COMMENT_VIDEOS).map(readComments))
	);

	const chats = Promise.all([lookup, offered]).then(([{ chat, past }, badges]) =>
		(badges?.length ?? 0) >= ALL_BADGES ? [] : sampleChats(chat, past)
	);

	const [{ basics }, previous, offeredBadges, commentSamples, chatSamples] = await Promise.all([
		page,
		peek<Perks>(perksKey(channelId)),
		offered,
		comments,
		chats
	]);

	const samples = [...commentSamples.filter((sample) => sample !== null), ...chatSamples];
	const picker = commentSamples.find((sample) => sample !== null);

	const emotes = toEmotes(
		[...(picker?.emojis ?? []), ...chatSamples.flatMap(({ emojis }) => emojis)],
		channelId
	);

	const seen = toBadges(samples.flatMap(({ badges }) => badges));

	const perks: Perks = {
		channel: {
			id: basics.id,
			username: basics.name,
			avatar: basics.avatar || undefined,
			source: basics.source,
			platform: 'youtube'
		},
		emotes: picker
			? emotes
			: [...new Map([...(previous?.emotes ?? []), ...emotes].map((e) => [e.id, e])).values()],
		badges: offeredBadges?.length
			? placeBadges(offeredBadges, seen)
			: mergeBadges(previous?.badges ?? [], seen),
		complete: !!offeredBadges?.length
	};

	await indexPerks(perks);

	return perks;
}

/** Emote and badge pages only know an image ID. An index, not a request cache */
function indexPerks(perks: Perks): Promise<void> {
	return storeAll(
		new Map(
			[...perks.emotes, ...perks.badges].map(({ id }) => [ownerKey(id), perks.channel.id])
		),
		OWNER_TTL
	);
}

export async function ensureIndexed(perks: Perks): Promise<void> {
	const first = perks.emotes[0] ?? perks.badges[0];

	if (first && !(await peek<string>(ownerKey(first.id)))) {
		log.info('YouTube', `Indexing the emojis and badges of ${perks.channel.id} again`);
		await indexPerks(perks);
	}
}

export function getPerks(
	channelId: string,
	known?: {
		page: Promise<ChannelPage>;
		lookup: Promise<StreamLookup>;
		uploads: Promise<Video[]>;
	}
): Promise<Perks> {
	return cached(perksKey(channelId), perksPolicy, () =>
		loadPerks(
			channelId,
			known?.page ?? loadChannelPage(channelId),
			known?.lookup ?? findStream(channelId).catch(() => noStream),
			known?.uploads ?? listUploads(channelId)
		)
	);
}

export async function findPerks(itemId: string): Promise<Perks | null> {
	try {
		const channelId = await peek<string>(ownerKey(itemId));
		return channelId ? await getPerks(channelId) : null;
	} catch (err) {
		log.warn('YouTube', `Could not get the channel of ${itemId}`, err);
		return null;
	}
}

export const membershipName = (i18n: Translator, months: number): string =>
	i18n.t('badge.youtube.membership', { count: months });

// YouTube accepts JPEG/PNG badges and renders GIF emoji as stills (support.google.com/youtube/answer/7544492)
export const toBadgeList = (badges: PerkBadge[], i18n: Translator): Badges[] =>
	badges.map(({ id, months }) => ({
		id,
		title: membershipName(i18n, months),
		version: '',
		description: null,
		image: badgeImage(id, 64),
		type: 'MEMBERS',
		provider: 'youtube',
		animated: false
	}));

export const toEmoteList = (emotes: PerkEmote[]): Emotes[] =>
	emotes.map(({ id, name }) => ({
		id,
		name,
		image: emoteImage(id, 96),
		owner: null,
		provider: 'youtube',
		animated: false
	}));
