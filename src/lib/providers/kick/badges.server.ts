import type { BadgeContext } from '#lib/server/providers/context.ts';
import type { GlobalRecord } from '#lib/server/providers/types.ts';
import type { Badges, Badge, User } from '#lib/types/common.ts';
import type { Translator } from '#lib/server/i18n.ts';
import type { KickUser } from './types';

import { subBadgeImage, readableName, getAvatar, kickOwner } from './shared.server';
import { ProviderError, requestJson, exists } from '#lib/server/http.ts';
import { findGlobalBadge } from '#lib/server/providers/context.ts';
import { compareName, sortBadges } from '#lib/utils/index.ts';
import { imageAnimated } from '#lib/server/metadata/files.ts';
import BadgeRecords from './data/global-badge-dates.json';
import { kickBadgeFiles } from './globalBadges.server';
import { getImageSizes } from '#lib/utils/images.ts';

const records: Record<string, GlobalRecord> = BadgeRecords;

const widths = getImageSizes('badge', 'kick').map(({ width }) => width);

const resized = (image: string, width: number): string =>
	image.startsWith('/') ? image : `${image.split('?')[0]}?width=${width}`;

export async function getKickGlobalBadges(i18n: Translator): Promise<Badges[]> {
	const files = await kickBadgeFiles();

	return sortBadges(
		Object.entries(files).map(([key, { image, createdAt, animated }]) => {
			const [id, version] = key.split('~');
			const added = createdAt ?? records[key]?.addedAt;
			// Without a version it is the first one, or any amount when that one is listed too
			const count = version ?? (`${id}~1` in files ? '0' : '1');
			const name =
				records[id]?.badgeName || i18n.t(`badge.kick.${id}`, { count }, readableName(id));
			const value = id === 'kicks_gifter' ? i18n.number(Number(count)) : null;

			return {
				id,
				title: value ? `${name} ${value}` : name,
				...(value && { label: name, value }),
				type: id === 'subscriber' ? 'SUBSCRIPTIONS' : 'GLOBALS',
				version: version || '1',
				description: null,
				image: resized(image, widths[widths.length - 1]),
				provider: 'kick',
				...(animated != null && { animated }),
				...(added && { createdAt: added })
			};
		})
	);
}

export async function getKickBadge(badgeId: string, ctx: BadgeContext): Promise<Badge> {
	const source = '[Kick] Badge';
	const { i18n, globals } = ctx;
	const [id, version, channel] = badgeId.split('/');

	let owner: User | null = null;
	let isGlobal = false;
	let badge: Badges;
	let images: string[];
	let related: Badges[] = [];

	if (!channel && !version && /^\d+$/.test(id)) {
		if (!(await exists(subBadgeImage(id)))) {
			throw new ProviderError(source, 404);
		}

		badge = {
			id,
			title: '',
			image: subBadgeImage(id),
			description: null,
			version: '',
			type: 'SUBSCRIPTIONS',
			provider: 'kick'
		};

		images = [subBadgeImage(id)];
		badge.animated = await imageAnimated(images[0]);
	} else if (!channel && (!version || /^\d{1,6}$/.test(version))) {
		const globalData = findGlobalBadge(globals, id, version ?? '1', 'kick');
		if (!globalData.badge) {
			throw new ProviderError(source, 404);
		}

		const isSubscriber = globalData.badge.id === 'subscriber';

		badge = {
			...globalData.badge,
			type: isSubscriber ? 'SUBSCRIPTIONS' : 'GLOBALS',
			description: isSubscriber ? null : globalData.badge.title
		};
		related = globalData.related;
		isGlobal = true;
		owner = kickOwner;
		const { image } = globalData.badge;
		images = widths.map((width) => resized(image, width));
		badge.animated ??= await imageAnimated(image);
	} else {
		const data = await requestJson<KickUser>(
			source,
			`https://kick.com/api/v1/channels/${encodeURIComponent(channel ?? version)}`
		).catch(() => {
			throw new ProviderError(source, 404);
		});

		if (!data?.user) {
			throw new ProviderError(source, 404);
		}

		const allBadges = data.subscriber_badges;
		if (!Array.isArray(allBadges)) {
			throw new ProviderError(source, 500);
		}

		const isId = /^\d+$/.test(id);
		const badgeData = allBadges.find((item) =>
			isId ? item.id.toString() === id : item.months.toString() === version
		);
		if (!badgeData) {
			throw new ProviderError(source, 404);
		}

		badge = {
			id: 'subscriber',
			title: i18n.duration(badgeData.months, true),
			description: null,
			version: `${badgeData.months}/${data.slug}`,
			type: 'SUBSCRIPTIONS',
			image: subBadgeImage(badgeData.id),
			provider: 'kick'
		};

		const userName = compareName(data.slug, data.user.username);
		owner = {
			id: data.id.toString(),
			avatar: data.user.profile_pic ?? getAvatar(data.id),
			source: `https://kick.com/${userName}`,
			username: userName,
			platform: 'kick'
		};

		const relatedBadges = allBadges
			.filter((item) => item.id !== badgeData.id)
			.map((item) => ({
				id: 'subscriber',
				title: i18n.t('channel.subscriber'),
				value: i18n.duration(item.months),
				description: null,
				version: `${item.months}/${data.slug}`,
				type: 'SUBSCRIPTIONS',
				image: subBadgeImage(item.id),
				provider: 'kick'
			}));

		const relatedGlobal = findGlobalBadge(
			globals,
			'subscriber',
			badgeData.months.toString(),
			'kick',
			true
		).related;

		badge.animated = await imageAnimated(badge.image);
		related = [...relatedBadges, ...relatedGlobal];
		images = [subBadgeImage(badgeData.id)];
	}

	return {
		id: badge.id,
		name: badge.title,
		animated: badge.animated,
		provider: 'kick',
		owner,
		images,
		description: badge.description,
		version: badge.version,
		related: { total: related.length, list: related },
		setId: null,
		type: badge.type,
		global: isGlobal,
		source: isGlobal || !owner ? null : `https://kick.com/${owner.username}/subscribe`,
		createdAt: badge.createdAt ? new Date(badge.createdAt) : null
	};
}
