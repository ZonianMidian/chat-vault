import type { Badges, Paints } from '#lib/types/common.ts';
import type { Translator } from './i18n';

import { fetchAllGlobalBadges } from './badges/fetchGlobals';
import { fetchAllGlobalPaints } from './paints/fetchPaints';
import { getProvider } from '#lib/providers/index.ts';
import { sample } from './sample';

/** Two full rows of each grid on a wide screen */
const BADGES = 18;
const PAINTS = 10;

/** Other global badges of the same provider, different on each visit */
export async function otherBadges(
	badge: { id: string; version: string; provider: string; global: boolean },
	i18n: Translator
): Promise<Badges[]> {
	const meta = getProvider(badge.provider);
	if (!badge.global || !meta) return [];

	const badges = await fetchAllGlobalBadges(i18n, undefined, meta);
	return sample(
		badges.filter(
			({ id, version, provider }) =>
				provider === badge.provider && !(id === badge.id && version === badge.version)
		),
		BADGES
	);
}

/** Other paints of the same provider, different on each visit */
export async function otherPaints(paint: { id: string; provider: string }): Promise<Paints[]> {
	const paints = await fetchAllGlobalPaints(undefined, paint.provider);
	return sample(
		paints.filter(({ id }) => id !== paint.id),
		PAINTS
	);
}
