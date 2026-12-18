import type { Extras, Badge } from '#lib/types/common.ts';

import { localBadgeDates } from '../metadata/dates';
import { getServerProvider } from '../providers';
import { log } from '#lib/server/logger.ts';

function emptyExtras(): Extras {
	return {
		createdAt: null,
		deletedAt: null,
		related: { total: 0, list: [] },
		origin: []
	};
}

async function buildExtras(badge: Badge): Promise<Extras> {
	const result = emptyExtras();

	const { provider } = badge;
	const version = badge.version.split('/')[0];
	const badgeId = `${badge.id}${version ? `/${version}` : ''}`;

	// Bare numeric IDs are channel sub badges, which no source dates
	if (/^\d{1,5}$/.test(badgeId)) return result;

	const local = localBadgeDates(provider, badge.id);
	result.createdAt = local.createdAt;
	result.deletedAt = local.deletedAt;

	const info = await getServerProvider(provider)?.extras?.badge?.(badge, badgeId);
	if (info) {
		result.createdAt = info.createdAt ?? result.createdAt;
		result.deletedAt ??= info.deletedAt;

		if (info.origin) result.origin.push(info.origin);
	}

	return result;
}

export async function fetchExtras(badge: Badge): Promise<Extras> {
	try {
		return await buildExtras(badge);
	} catch (err) {
		log.error('Badge', `Could not get the extras of ${badge.provider}/${badge.id}`, err);
		return emptyExtras();
	}
}
