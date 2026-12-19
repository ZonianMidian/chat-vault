import type { Badges } from '#lib/types/common.ts';
import type { JilTVBadge } from './types';

import { transformUser, userFields, gql } from './shared.server';
import { webpAnimated } from '#lib/server/metadata/files.ts';
import { getImageSizes } from '#lib/utils/images.ts';
import { ProviderError } from '#lib/server/http.ts';
import { toIsoDate } from '#lib/utils/index.ts';

const SUPPORTER = /^(.+ Supporter) - (\d+ (?:Month|Year)s?(?:, \d+ Months?)?)$/;

const supporterText = (name: string) => {
	const match = SUPPORTER.exec(name);
	return match ? { label: match[1], value: match[2] } : {};
};

export async function getJilTVGlobalBadges(): Promise<Badges[]> {
	const source = '[JilTV] Global Badges';
	const { badges } = await gql<{ badges: JilTVBadge[] }>(
		source,
		`query GlobalBadges {
			badges {
				id name description imageUrl ownerCount createdAt
				creator { ${userFields} }
				designers { ${userFields} }
			}
		}`
	);
	if (!Array.isArray(badges) || !badges.length) throw new ProviderError(source, 502);
	const sizes = getImageSizes('badge', 'jiltv');

	return Promise.all(
		badges.map(async (badge) => {
			if (
				!badge?.id ||
				!badge.name ||
				!Number.isInteger(badge.ownerCount) ||
				!Array.isArray(badge.designers) ||
				!/^https:\/\/cdn\.jiltv\.app\/badges\/[\w-]+\.(png|webp)$/.test(badge.imageUrl)
			)
				throw new ProviderError(source, 502);
			const { id, name, description, imageUrl, ownerCount, createdAt, designers } = badge;
			const creator = badge.creator ?? designers[0];
			const artists = designers
				.filter((designer) => designer.id !== creator.id)
				.map((designer) => transformUser(source, designer));
			return {
				id,
				title: name,
				...supporterText(name),
				description,
				version: '',
				provider: 'jiltv',
				type: 'GLOBALS',
				image: imageUrl,
				images: sizes.map(() => imageUrl),
				animated: imageUrl.endsWith('.webp') ? await webpAnimated(imageUrl) : false,
				uses: ownerCount,
				createdAt: toIsoDate(createdAt),
				...(creator && { creator: transformUser(source, creator) }),
				artists
			};
		})
	);
}
