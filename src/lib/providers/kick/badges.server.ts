import type { BadgeContext } from '#lib/server/providers/context.ts';
import type { Badges, Badge, User } from '#lib/types/common.ts';
import type { Translator } from '#lib/server/i18n.ts';
import type { KickUser } from './types';

import { resizeImageUrl, compareName, sortBadges } from '#lib/utils/index.ts';
import { ProviderError, requestJson, exists } from '#lib/server/http.ts';
import { subBadgeImage, getAvatar, kickOwner } from './shared.server';
import { findGlobalBadge } from '#lib/server/providers/context.ts';
import { imageAnimated } from '#lib/server/metadata/files.ts';
import DateData from './data/badge-dates.json';

interface Dates {
	badgeName: string | null;
	addedAt: string | null;
	removedAt: string | null;
}

const badgeFiles = Object.keys(
	import.meta.glob('/static/images/badge/kick/*.{svg,png}', {
		import: 'default',
		query: 'url',
		eager: true
	})
).map((path) => path.split('/').pop() ?? '');

export function getKickGlobalBadges(i18n: Translator): Badges[] {
	const dates = DateData as Record<string, Dates>;

	return sortBadges(
		badgeFiles.map((file) => {
			const [id, version] = file.replace(/\.(svg|png)$/, '').split('~');

			return {
				id,
				title:
					dates[id]?.badgeName ||
					i18n.t(`badge.kick.${id}`, { count: version || '0' }, id),
				type: id === 'subscriber' ? 'SUBSCRIPTIONS' : 'GLOBALS',
				version: version || '1',
				description: null,
				animated: false,
				image: `/images/badge/kick/${file}`,
				provider: 'kick'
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
			image: resizeImageUrl(subBadgeImage(id), 72),
			description: null,
			version: '',
			type: 'SUBSCRIPTIONS',
			provider: 'kick'
		};

		images = Array(3).fill(subBadgeImage(id));
		badge.animated = await imageAnimated(images[0]);
	} else if (!channel && (!version || /^\d{1,5}$/.test(version))) {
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
		images = Array(3).fill(globalData.badge.image);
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
		images = Array(3).fill(subBadgeImage(badgeData.id));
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
		createdAt: null
	};
}
