import type { BadgeContext } from '#lib/server/providers/context.ts';
import type { Badges, Badge, User } from '#lib/types/common.ts';
import type { TwitchBadge, TwitchUser } from './types';
import type { Translator } from '#lib/server/i18n.ts';

import { getSubscriptionTier, compareName, sortBadges, UUID } from '#lib/utils/index.ts';
import { twitchAvatar, twitchGql } from '#lib/server/sources/twitch/index.ts';
import { findGlobalBadge } from '#lib/server/providers/context.ts';
import { GLOBAL_BADGES, channelBadges } from './queries.server';
import { ProviderError, exists } from '#lib/server/http.ts';
import { storeAll, peek } from '#lib/server/cache.ts';
import { getTwitchUser } from './emotes.server';
import { TWITCH_ID } from './shared.server';

const twitchOwner = async (): Promise<User> => ({
	id: TWITCH_ID,
	avatar: await twitchAvatar({ id: TWITCH_ID }),
	source: 'https://twitch.tv/Twitch',
	platform: 'twitch',
	username: 'Twitch'
});

const BADGE_INDEX_TTL = 30 * 24 * 60 * 60;

const BADGE_UUID = /^[\da-fA-F]{8}-([\da-fA-F]{4}-){3}[\da-fA-F]{12}$/;

const badgeIndexKey = (uuid: string): string => `twitch:badge:${uuid.toLowerCase()}`;

/**
 * Maps badge image UUIDs to their channel. Twitch has no lookup by UUID, so a pasted image link
 * only resolves once its channel was loaded. An index filled as a side effect, not a request
 * cache, so it is stored directly
 */
export function indexChannelBadges(
	channelId: string,
	badges: TwitchBadge[] | null | undefined
): void {
	const entries = new Map<string, string>();

	for (const badge of badges ?? []) {
		const uuid = badge.image_url_4x?.match(UUID)?.[0];
		if (uuid) entries.set(badgeIndexKey(uuid), `${badge.setID}/${badge.version}/${channelId}`);
	}

	void storeAll(entries, BADGE_INDEX_TTL);
}

export async function resolveTwitchBadgeId(id: string, globals: Badges[]): Promise<string> {
	if (!BADGE_UUID.test(id)) return id;

	const uuid = id.toLowerCase();
	const global = globals.find(
		(b) => b.provider === 'twitch' && b.image.toLowerCase().includes(uuid)
	);
	if (global) return `${global.id}/${global.version}`;

	return (await peek<string>(badgeIndexKey(uuid))) ?? id;
}

/** Single-channel event badges, StreamDatabase lists them per channel */
export const customBadges = [
	'kc-subathon-2024',
	'ariatopia',
	'plaqueboymax-mixtape',
	'speed-does-america',
	'mafiathon-3-badge',
	'k4sen-con-2025',
	'1044725354-t-meow',
	'campaign'
];

export const getType = (type: string, isGlobal = false): string | null => {
	switch (type) {
		case 'bits':
			return 'BITS_BADGE_TIERS';
		case 'subscriber':
			return 'SUBSCRIPTIONS';
		case 'flair':
			return 'FLAIR';
		case 'points':
			return 'CHANNEL_POINTS';
		default:
			if (isGlobal) return 'GLOBALS';

			if (type.startsWith('campaign')) {
				if (type.endsWith('mw')) return 'WATCHTIME';
				if (type.endsWith('sub')) return 'SUB_OR_GIFT';
			}

			if (customBadges.includes(type)) return 'SPECIAL_EVENT';
			return null;
	}
};

function badgeValue(badge: TwitchBadge, i18n: Translator): string | undefined {
	if (badge.setID === 'bits') return i18n.number(Number(badge.version));
	if (badge.setID === 'subscriber') return i18n.duration(Number(badge.version));
	return undefined;
}

export async function getTwitchGlobalBadges(i18n: Translator): Promise<Badges[]> {
	const source = '[Twitch] Global Badges';
	const badges = (
		await twitchGql<{ badges?: TwitchBadge[] | null }>(source, GLOBAL_BADGES, {}, i18n.locale)
	).badges;

	if (
		badges != null &&
		(!Array.isArray(badges) ||
			badges.some(
				(badge) => !badge?.setID || typeof badge.version !== 'string' || !badge.image_url_4x
			))
	)
		throw new ProviderError(source, 502);
	if (!badges || badges.length === 0) {
		throw new ProviderError(source, 404);
	}

	return sortBadges(
		badges.map((badge) => ({
			id: badge.setID,
			title: badge.title,
			value: badgeValue(badge, i18n),
			version: badge.version,
			type: getType(badge.setID, true),
			description:
				badge.description?.trim()?.length > 0 && badge.setID !== 'subscriber'
					? badge.description
					: null,
			image: badge.image_url_4x,
			clickAction: badge.onClickAction,
			clickURL: badge.clickURL,
			animated: false,
			provider: 'twitch'
		}))
	);
}

const flairImage = (owner: string, version: string, size: number): string =>
	`https://badge-flair-twitch-subs-aws.s3-us-west-2.amazonaws.com/${owner}/${version}/${size}x${size}.png`;

/** Tier 2/3 sub flair, falls back to Twitch's default images */
async function getTwitchFlair(
	version: string,
	channel: string | undefined,
	isId: boolean,
	i18n: Translator
): Promise<Badge> {
	if (!['2000', '3000'].includes(version)) {
		throw new ProviderError('[Twitch] Badge', 404);
	}

	const owner = channel ? await getTwitchUser(channel, isId) : await twitchOwner();

	let flairOwner = 'default';
	if (channel && owner.id && (await exists(flairImage(owner.id, version, 18)))) {
		flairOwner = owner.id;
	}

	return {
		id: 'flair',
		name: i18n.t('common.flair'),
		animated: false,
		provider: 'twitch',
		owner,
		images: [18, 36, 72].map((size) => flairImage(flairOwner, version, size)),
		description: null,
		version: `${version}/${owner.id}`,
		related: { total: 0, list: [] },
		setId: null,
		type: 'FLAIR',
		tier: Number(version) / 1000,
		global: flairOwner === 'default',
		source: channel ? `https://twitch.tv/subs/${owner.username}` : null,
		createdAt: null
	};
}

/** `idCode` is `setId/version[/channel]`, `flair/<tier>000[/channel]` or a bare image UUID */
export async function getTwitchBadge(idCode: string, ctx: BadgeContext): Promise<Badge> {
	const source = '[Twitch] Badge';
	const { i18n, globals } = ctx;
	const [id, version, channel] = idCode.split('/');

	const isId = /^\d{1,10}$/.test(channel ?? version);
	const isUUID = BADGE_UUID.test(id);

	if (id === 'flair') {
		return getTwitchFlair(version, channel, isId, i18n);
	}

	let owner: User | null = null;
	let isGlobal = false;
	let badge: Badges;
	let related: Badges[] = [];

	if (!channel && !version && isUUID) {
		const url = `https://static-cdn.jtvnw.net/badges/v1/${id}/3`;
		if (!(await exists(url))) {
			throw new ProviderError(source, 404);
		}

		const globalBadge = globals.find((b) => b.image.includes(id));

		if (globalBadge) {
			badge = globalBadge;
			isGlobal = true;
			owner = await twitchOwner();
			related = globals.filter(
				(b) =>
					b.id === globalBadge.id &&
					b.version !== globalBadge.version &&
					b.provider === 'twitch'
			);
		} else {
			badge = {
				id,
				title: '',
				image: url,
				description: null,
				version: '',
				animated: false,
				provider: 'twitch'
			};
		}
	} else if (!channel && !isUUID) {
		const globalData = findGlobalBadge(globals, id, version ?? '1', 'twitch');
		if (!globalData.badge) {
			throw new ProviderError(source, 404);
		}

		badge = globalData.badge;
		related = globalData.related;
		isGlobal = true;
		owner = await twitchOwner();
	} else {
		const userData = (
			await twitchGql<{ user: TwitchUser | null }>(
				source,
				channelBadges(isId),
				{ user: isId ? (channel ?? version) : (channel ?? version).toLowerCase() },
				i18n.locale
			)
		).user;

		if (!userData?.broadcastBadges?.length) {
			throw new ProviderError(source, 404);
		}

		const badges = userData.broadcastBadges;
		indexChannelBadges(userData.id, badges);

		const data = badges.find((b) =>
			isUUID ? b.image_url_4x.includes(id) : b.setID === id && b.version === version
		);

		if (!data) {
			throw new ProviderError(source, 404);
		}

		const tier = getSubscriptionTier(Number(data.version));

		badge = {
			id: data.setID,
			title: data.title,
			value: data.setID === 'bits' ? i18n.number(Number(data.version)) : undefined,
			version: `${data.version}/${userData.id}`,
			description: data.description,
			clickAction: data.onClickAction?.length ? data.onClickAction.toLowerCase() : null,
			clickURL: data.clickURL ?? null,
			image: data.image_url_4x,
			animated: false,
			provider: 'twitch'
		};

		const relatedBadges = badges
			.filter(
				(b) =>
					b.setID === data.setID &&
					b.version !== data.version &&
					b.id !== data.id &&
					(b.setID !== 'subscriber' || getSubscriptionTier(Number(b.version)) === tier)
			)
			.map((b) => ({
				id: b.setID,
				title: b.title,
				value: badgeValue(b, i18n),
				version: `${b.version}/${userData.id}`,
				description: b.description,
				image: b.image_url_4x,
				animated: false,
				provider: 'twitch'
			}));

		const relatedGlobal = findGlobalBadge(
			globals,
			data.setID,
			data.version,
			'twitch',
			true
		).related;

		related = [...sortBadges(relatedBadges), ...relatedGlobal];

		const userName = compareName(userData.login, userData.displayName);
		owner = {
			id: userData.id,
			avatar: userData.profileImageURL,
			source: `https://twitch.tv/${userName}`,
			platform: 'twitch',
			username: userName
		};
	}

	const badgeId = badge.image.match(UUID);
	const versionNum = Number(badge.version.split('/')[0]);

	return {
		id: badge.id,
		name: badge.id === 'subscriber' ? i18n.duration(versionNum, true) : badge.title,
		animated: false,
		provider: 'twitch',
		owner,
		images: [1, 2, 3].map(
			(scale) => `https://static-cdn.jtvnw.net/badges/v1/${badgeId}/${scale}`
		),
		description: badge.description,
		uses: badge.uses,
		cost: badge.id === 'bits' ? versionNum : undefined,
		version: badge.version ?? '1',
		clickAction: badge.clickAction,
		clickURL:
			badge.clickAction === 'subscribe'
				? `https://twitch.tv/subs/${owner?.username}`
				: badge.clickAction === 'GET_TURBO'
					? 'https://twitch.tv/turbo'
					: (badge.clickURL ?? null),
		related: { total: related.length, list: related },
		setId: null,
		global: isGlobal,
		tier: badge.id === 'subscriber' ? getSubscriptionTier(versionNum) : undefined,
		type: getType(badge.id, isGlobal),
		source:
			isGlobal || !owner
				? null
				: `https://twitch.tv/${badge.id === 'subscriber' ? 'subs/' : ''}${owner.username}`,
		createdAt: null
	};
}
