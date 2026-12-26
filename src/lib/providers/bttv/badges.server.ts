import type { Channels, Badges } from '#lib/types/common.ts';
import type { Translator } from '#lib/server/i18n.ts';

import { getBTTVBadgeUserIds, getBTTVProBadges } from '#lib/server/sources/lilb/index.ts';
import { twitchUserPage, twitchIdPage } from '#lib/providers/twitch/users.server.ts';
import { ProviderError, requestJson } from '#lib/server/http.ts';
import { policies, cached } from '#lib/server/cache.ts';
import { getImageSizes } from '#lib/utils/images.ts';
import { log } from '#lib/server/logger.ts';
import { API } from './shared.server';

interface Member {
	providerId: string;
	badge: { type: number; description: string; svg: string };
}

async function memberCatalog() {
	const source = '[BetterTTV] Global Badges';
	const members = await requestJson<Member[]>(source, `${API}/cached/badges/twitch`);
	if (!Array.isArray(members)) throw new ProviderError(source, 502);

	const groups = new Map<number, { title: string; image: string; users: Set<string> }>();
	for (const member of members) {
		if (!member?.providerId) continue;
		const { providerId, badge } = member;
		if (
			!Number.isInteger(badge?.type) ||
			!badge.description ||
			!/^https:\/\/cdn\.betterttv\.net\/badges\/[\w-]+\.svg$/.test(badge.svg)
		)
			continue;

		const { type, description, svg } = badge;
		if (!groups.has(type))
			groups.set(type, { title: description, image: svg, users: new Set() });
		groups.get(type)!.users.add(String(providerId));
	}
	if (!groups.size) throw new ProviderError(source, 502);

	return [...groups]
		.sort(([a], [b]) => a - b)
		.map(([type, { title, image, users }]) => ({
			ids: [...users],
			badge: {
				id: String(type),
				title,
				version: '',
				provider: 'bttv',
				type: 'GLOBALS',
				description: null,
				image,
				animated: false,
				uses: users.size
			}
		}));
}

const memberBadges = () => cached('source:bttv:badges', policies.globals, memberCatalog);

export async function getBTTVBadgeUsers(id: string, page: number): Promise<Channels> {
	const entry = (await memberBadges()).find(({ badge }) => badge.id === id);
	if (entry) return twitchUserPage('ids', entry.ids, page);

	const pro = await getBTTVProBadges();
	if (!pro.some((badge) => badge.id === id)) throw new ProviderError('[BetterTTV] Badge', 404);
	return twitchIdPage((...args) => getBTTVBadgeUserIds(id, ...args), page);
}

async function proBadges(i18n: Translator): Promise<Badges[]> {
	const badges = await getBTTVProBadges();
	return badges.map(({ id, tier, count }) => ({
		id,
		title: i18n.t('badge.bttv_pro', { tier }),
		label: 'BetterTTV Pro',
		value: i18n.t('set.tier', { tier }),
		version: '',
		provider: 'bttv',
		type: 'GLOBALS',
		description: null,
		image: `https://cdn.betterttv.net/badges/pro/${id}.webp`,
		uses: count
	}));
}

export async function getBTTVGlobalBadges(i18n: Translator): Promise<Badges[]> {
	const [members, pro] = await Promise.all([
		memberBadges(),
		proBadges(i18n).catch((err) => {
			log.warn('BetterTTV', 'Could not list the Pro badges', err);
			return [];
		})
	]);
	const sizes = getImageSizes('badge', 'bttv');
	return [...members.map(({ badge }) => badge), ...pro].map((badge) => ({
		...badge,
		images: sizes.map(() => badge.image)
	}));
}
