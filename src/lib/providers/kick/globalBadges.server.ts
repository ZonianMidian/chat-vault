import type {
	KickDropCampaigns,
	KickLivestreams,
	KickChatHistory,
	KickUserProfile,
	KickChatBadge
} from './types';
import type { GlobalRecord } from '#lib/server/providers/types.ts';

import { ProviderError, requestJson, requestOk } from '#lib/server/http.ts';
import { policies, cached, peek } from '#lib/server/cache.ts';
import { imageAnimated } from '#lib/server/metadata/files.ts';
import { publishKickBadges } from './publishBadges.server';
import BadgeRecords from './data/global-badge-dates.json';
import { createQueue } from '#lib/server/queue.ts';
import { config } from '#lib/server/config.ts';
import { uploadDate } from './shared.server';
import { log } from '#lib/server/logger.ts';

export interface KickBadgeFile {
	image: string;
	createdAt?: string | null;
	/** Unset for the files that could not be inspected */
	animated?: boolean;
}

type Found = Map<string, string>;

const API = 'https://web.kick.com/api/v1';
const SITE = 'https://kick.com/api/v2';
const COMBINED_CHAT = 'https://combinedchat.com/kick-badges';
const SOURCE = '[Kick] Global Badges';
const CACHE_KEY = 'source:kick:badges';
const LISTED_KEY = `${CACHE_KEY}:listed`;

/** As often as the other global lists refresh */
const policy = { ...policies.static, ttl: config.cache.globalsMaxAge || 60 * 60 };
const listedPolicy = { ...policies.static, ttl: 60 * 60 };

/**
 * Channels picked at random from the most watched, so later samples reach others. Kick starts
 * refusing chat histories after about 70 in a burst
 */
const POOL = 100;
const CHATS = 8;
const DROP_CHATS = 4;
const PROFILES = 4;
const CONCURRENCY = 5;
const TIMEOUT = 5000;

const catalogue: Record<string, KickBadgeFile> = Object.fromEntries(
	Object.entries(BadgeRecords as Record<string, GlobalRecord>).flatMap(([key, record]) =>
		record.image && !record.removedAt && !record.removed
			? [[key, { image: record.image, animated: !!record.animated }]]
			: []
	)
);

/** Levels nobody was seen with yet use the drawing of Kick's site until their file is found */
const isStandIn = (key: string): boolean =>
	/^level(~|$)/.test(key) && !!catalogue[key]?.image.startsWith('/');

const isKnown = (key: string): boolean => key in catalogue && !isStandIn(key);

const levelKey = (level: number): string => `level~${level}`;

/** The ID alone of a badge whose versions are listed from `~1` does not say which one it is */
const isAmbiguous = (key: string): boolean => !(key in catalogue) && `${key}~1` in catalogue;

/** ID of the badge in the records, `null` for channel badges and anything unexpected */
function badgeKey({ name, badge_type, metadata }: KickChatBadge): string | null {
	if (badge_type !== 'global' || !/^[a-z\d][\w-]*$/i.test(name ?? '')) return null;
	if (name !== 'level') return name;

	const level = metadata?.level;
	return Number.isInteger(level) ? levelKey(level!) : null;
}

function badgeImage(value: string): string | null {
	const url = URL.parse(value);
	if (url?.protocol !== 'https:' || !url.hostname.endsWith('.kick.com')) return null;
	return url.origin + url.pathname;
}

function collect(found: Found, badges: KickChatBadge[] | undefined): void {
	for (const badge of badges ?? []) {
		const key = badgeKey(badge);
		const image = key && badgeImage(badge.image_url);
		if (image) found.set(key, image);
	}
}

function pick<T>(items: T[], count: number): T[] {
	return items
		.map((item) => ({ item, order: Math.random() }))
		.sort((a, b) => a.order - b.order)
		.slice(0, count)
		.map(({ item }) => item);
}

async function liveChannels(limit: number, category?: number) {
	const filter = category ? `&category_id=${category}` : '';
	const live = await requestJson<KickLivestreams>(
		SOURCE,
		`${API}/livestreams?limit=${limit}&sort=viewer_count_desc${filter}`,
		{ timeout: TIMEOUT }
	);
	return (live?.data?.livestreams ?? []).flatMap(({ channel }) => channel ?? []);
}

/**
 * Channels of the categories whose drops give a badge now, where its first owners chat. The
 * campaigns themselves name neither the badge's ID nor its file
 */
async function dropChannels() {
	const campaigns = await requestJson<KickDropCampaigns>(SOURCE, `${API}/drops/campaigns`, {
		timeout: TIMEOUT
	});
	const categories = (campaigns?.data ?? [])
		.filter(
			({ status, rewards }) =>
				status === 'active' && rewards?.some((r) => r.in_app_reward_type === 'badge')
		)
		.flatMap(({ category }) => category?.id ?? []);

	const channels = await Promise.all(
		pick([...new Set(categories)], 3).map((id) => liveChannels(DROP_CHATS, id))
	);
	return pick(channels.flat(), DROP_CHATS);
}

/** Reads a page per item and stops at the first refusal, keeping what it has */
async function sample<T>(items: T[], read: (item: T, found: Found) => Promise<void>) {
	const found: Found = new Map();
	const queued = createQueue(CONCURRENCY);
	let refused: unknown = null;
	let done = 0;

	await Promise.all(
		items.map((item) =>
			queued(async () => {
				if (refused) return;
				await read(item, found).then(
					() => done++,
					(err: unknown) => (refused = err)
				);
			})
		)
	);

	if (!done) throw refused ?? new ProviderError(SOURCE, 503);
	return found;
}

/** Badges people wear in live chats */
async function chatBadges(): Promise<Found> {
	const [drops, live] = await Promise.all([dropChannels().catch(() => []), liveChannels(POOL)]);
	const ids = new Set(drops.map(({ id }) => id));
	for (const { id } of pick(live, CHATS)) if (ids.size < CHATS) ids.add(id);

	return sample([...ids], async (id, found) => {
		const history = await requestJson<KickChatHistory>(SOURCE, `${API}/chat/${id}/history`, {
			timeout: TIMEOUT
		});
		for (const { sender } of history?.data?.messages ?? [])
			collect(found, sender?.identity?.badges_v2);
	});
}

/** Every badge the most watched streamers own, worn or not */
async function profileBadges(): Promise<Found> {
	const slugs = pick(await liveChannels(POOL), PROFILES).map(({ slug }) =>
		encodeURIComponent(slug)
	);

	return sample(slugs, async (slug, found) => {
		const profile = await requestJson<KickUserProfile>(
			SOURCE,
			`${SITE}/channels/${slug}/users/${slug}`,
			{ timeout: TIMEOUT }
		);
		collect(found, profile?.badges_v2);
	});
}

/** The list Combined Chat keeps, read from the names of the files on Kick's CDN */
async function listedBadges(): Promise<Found> {
	const res = await requestOk(SOURCE, COMBINED_CHAT, { timeout: TIMEOUT });
	const found: Found = new Map();

	const files =
		/https:\/\/ext\.cdn\.kick\.com\/chat\/badges\/([a-z\d][\w-]*)_[\da-f-]{36}\.\w+/gi;
	for (const [image, name] of (await res.text()).matchAll(files))
		found.set(/^\d+$/.test(name) ? levelKey(Number(name)) : name, image);

	if (!found.size) throw new ProviderError(SOURCE, 502);
	return found;
}

/** Adds to what earlier refreshes found: a badge nobody wears right now still exists */
async function discover(): Promise<Record<string, KickBadgeFile>> {
	const stored = (await peek<Record<string, KickBadgeFile>>(CACHE_KEY)) ?? {};
	const badges = Object.fromEntries(Object.entries(stored).filter(([key]) => !isAmbiguous(key)));

	const listing = cached(LISTED_KEY, listedPolicy, async () => [...(await listedBadges())]);
	const results = await Promise.allSettled([
		listing.then((entries): Found => new Map(entries)),
		profileBadges(),
		chatBadges()
	]);
	const [listed, ...official] = results.map((result) => {
		if (result.status === 'fulfilled') return result.value;
		log.debug('Badge', 'A source of Kick badges failed', result.reason);
		return null;
	});
	if (!listed && !official.some(Boolean)) throw new ProviderError(SOURCE, 503);

	const found: Found = new Map(official.flatMap((source) => [...(source ?? [])]));
	// Only Kick can replace the file of a known badge
	for (const [key, image] of listed ?? [])
		if (!found.has(key) && !isKnown(key) && !(key in badges)) found.set(key, image);

	await Promise.all(
		[...found].map(async ([key, image]) => {
			if (isAmbiguous(key)) return;
			// Role badges are part of Kick's site, so the repository has a copy of them
			if (catalogue[key]?.image.startsWith('/') && !isStandIn(key)) return;
			if (catalogue[key]?.image === image) {
				delete badges[key];
				return;
			}
			if (badges[key]?.image === image) return;

			const [uploadedAt, animated] = await Promise.all([
				uploadDate(image),
				imageAnimated(image)
			]);
			// Unreachable files are tried again on the next refresh
			if (uploadedAt !== undefined)
				badges[key] = { image, createdAt: isKnown(key) ? null : uploadedAt, animated };
		})
	);

	const fresh = Object.entries(badges).filter(([key]) => !isKnown(key));
	if (config.git.publishBadges && fresh.length) {
		publishKickBadges(Object.fromEntries(fresh)).then(
			(title) => title && log.info('Badge', `Published "${title}"`),
			(err: unknown) => log.warn('Badge', 'Could not publish the new Kick badges', err)
		);
	}

	return badges;
}

/**
 * Kick has no endpoint that lists its global badges: the bundled catalogue, updated with the badges
 * seen in chats, in profiles and in a list kept by others
 */
export async function kickBadgeFiles(): Promise<Record<string, KickBadgeFile>> {
	// Shared by every locale of the global list
	const discovered = await cached(CACHE_KEY, policy, discover).catch((err: unknown) => {
		log.warn('Badge', 'Could not look for new Kick badges, using the bundled ones', err);
		return {};
	});

	return { ...catalogue, ...discovered };
}
