import type { Translator } from '#lib/server/i18n.ts';
import type { Badges } from '#lib/types/common.ts';

import { labeledTitle, durationText } from '#lib/utils/duration.ts';
import { ProviderError } from '#lib/server/http.ts';
import { defaultLocale } from '#lib/i18n/index.ts';
import { ulidDate } from '#lib/utils/ids.ts';
import { gql } from './shared.server';

interface STVBadge {
	id: string;
	name: string;
	description: string | null;
	tags: string[];
	images: { url: string; scale: number; frameCount: number }[];
}

const query = `query GlobalBadges {
	badges {
		badges { id name description tags images { url scale frameCount } }
	}
}`;

const SUBSCRIBER_PREFIX = '7TV Subscriber - ';
const subscriber = /^7TV Subscriber - (?:(\d+) Years?(?:, (\d+) Months?)?|(\d+) Months?)(, V\d+)?$/;

type BadgeText = Pick<Badges, 'title' | 'label' | 'value'>;

export function badgeText(name: string, i18n: Translator): BadgeText {
	const match = subscriber.exec(name);
	if (!match) return { title: name };

	const years = Number(match[1] ?? 0);
	const months = Number(match[2] ?? match[3] ?? 0);
	if (!Number.isSafeInteger(years) || !Number.isSafeInteger(months) || !(years || months))
		return { title: name };

	const version = match[4] ?? '';
	const label = i18n.t('badge.stv_subscriber');
	const value =
		i18n.locale === defaultLocale
			? name.slice(SUBSCRIBER_PREFIX.length, name.length - version.length)
			: durationText(years, months, i18n.locale, true);
	return { title: labeledTitle(label, value) + version, label: label + version, value };
}

export const badgeTitle = (name: string, i18n: Translator) => badgeText(name, i18n).title;

export async function get7TVGlobalBadges(i18n: Translator): Promise<Badges[]> {
	const source = '[7TV] Global Badges';
	const data = await gql<{ badges: { badges: STVBadge[] } }>(source, 'GlobalBadges', query, {});
	const badges = data.badges?.badges;
	if (!Array.isArray(badges) || !badges.length) throw new ProviderError(source, 502);

	return badges.map((badge) => {
		if (!badge?.id || !badge.name || !Array.isArray(badge.images))
			throw new ProviderError(source, 502);

		// Animated badges also have single-frame "_static" files at the same scales.
		const files = badge.images
			.filter((file) =>
				/^https:\/\/cdn\.7tv\.app\/badge\/[\w-]+\/\d+x\.webp$/.test(file?.url)
			)
			.sort((a, b) => a.scale - b.scale);
		const image = files.at(-1)?.url;
		if (!image || files.some((file) => !Number.isInteger(file.frameCount)))
			throw new ProviderError(source, 502);

		return {
			id: badge.id,
			...badgeText(badge.name, i18n),
			version: '',
			provider: '7tv',
			type: 'GLOBALS',
			description: badge.description?.trim() || null,
			tags: badge.tags,
			createdAt: ulidDate(badge.id),
			image,
			images: files.map(({ url }) => url),
			animated: files.some(({ frameCount }) => frameCount > 1)
		};
	});
}
