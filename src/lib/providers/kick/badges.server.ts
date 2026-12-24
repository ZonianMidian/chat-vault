import type { BadgeContext } from '#lib/server/providers/context.ts';
import type { Badges, Badge, User } from '#lib/types/common.ts';
import type { KickBadgeFile } from './globalBadges.server';
import type { Translator } from '#lib/server/i18n.ts';
import type { KickUser } from './types';

import { subBadgeImage, readableName, getAvatar, kickOwner } from './shared.server';
import { ProviderError, requestJson, exists } from '#lib/server/http.ts';
import { findGlobalBadge } from '#lib/server/providers/context.ts';
import { compareName, sortBadges } from '#lib/utils/index.ts';
import { imageAnimated } from '#lib/server/metadata/files.ts';
import { kickBadgeFiles } from './globalBadges.server';
import { getImageSizes } from '#lib/utils/images.ts';
import DateData from './data/badge-dates.json';

interface Dates {
	badgeName: string | null;
	addedAt: string | null;
	removedAt: string | null;
}

const roleImages = Object.fromEntries(
	Object.keys(
		import.meta.glob('/static/images/badge/kick/*.svg', {
			import: 'default',
			query: 'url',
			eager: true
		})
	).map((path) => {
		const file = path.split('/').pop() ?? '';
		return [
			file.replace(/\.svg$/, ''),
			{ image: `/images/badge/kick/${file}`, animated: false }
		];
	})
);

const widths = getImageSizes('badge', 'kick').map(({ width }) => width);

const resized = (image: string, width: number): string =>
	image.startsWith('/') ? image : `${image.split('?')[0]}?width=${width}`;

export async function getKickGlobalBadges(i18n: Translator): Promise<Badges[]> {
	const dates = DateData as Record<string, Dates>;
	const files: Record<string, KickBadgeFile> = { ...(await kickBadgeFiles()), ...roleImages };

	return sortBadges(
		Object.entries(files).map(([key, { image, createdAt, animated }]) => {
			const [id, version] = key.split('~');
			const added = createdAt ?? dates[key]?.addedAt;

			return {
				id,
				title:
					dates[id]?.badgeName ||
					i18n.t(`badge.kick.${id}`, { count: version || '0' }, readableName(id)),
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
