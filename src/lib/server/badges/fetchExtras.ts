import type { Extras, Badge } from '#lib/types/common.ts';

import { badgeRecordId, globalRecords, isRemoved } from '../metadata/records';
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

	const lookup = getServerProvider(provider)?.extras?.badge?.(badge, badgeId);
	const [records, info] = await Promise.all([
		badge.global ? globalRecords('badges', provider) : null,
		lookup?.catch((err: unknown) => {
			log.error('Badge', `Could not get the history of ${provider}/${badgeId}`, err);
			return null;
		})
	]);

	const record = records?.[badgeRecordId({ id: badge.id, version })];
	result.createdAt = record?.addedAt ? new Date(record.addedAt) : null;
	result.deletedAt = record?.removedAt ? new Date(record.removedAt) : null;

	if (info) {
		result.createdAt ??= info.createdAt;
		result.deletedAt ??= info.deletedAt;

		if (info.origin) result.origin.push(info.origin);
	}

	// Other sources can still list the removal of a badge that came back
	if (record && !isRemoved(record)) result.deletedAt = null;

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
