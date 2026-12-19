import type { UsageCounts } from '#lib/server/providers/types.ts';

import { ProviderError, requestJson } from '#lib/server/http.ts';
import { policies, cached } from '#lib/server/cache.ts';

export function get7TVBadgeLogins(id: string): Promise<string[]> {
	return cached(`source:lilb:badge:${id}`, policies.list, async () => {
		const source = '[LilB] 7TV Badge Users';
		const data = await requestJson<{ users: string[] }>(
			source,
			`https://api.lilb.dev/cosmetic/badge/${encodeURIComponent(id)}`
		);
		if (!Array.isArray(data?.users)) throw new ProviderError(source, 502);
		// Large badges list fewer logins than ownerCount. Only the listed users can be paged
		return [
			...new Set(
				data.users
					.filter((login) => typeof login === 'string' && /^\w{1,25}$/.test(login))
					.map((login) => login.toLowerCase())
			)
		];
	});
}

export async function get7TVBadgeOwners(): Promise<UsageCounts> {
	const source = '[LilB] 7TV Badge Owners';
	const data = await requestJson<{ badges: { id: string; count: number }[] }>(
		source,
		'https://api.lilb.dev/cosmetic/owners'
	);
	if (!Array.isArray(data?.badges)) throw new ProviderError(source, 502);

	return Object.fromEntries(
		data.badges
			.filter((entry) => entry?.id && Number.isSafeInteger(entry.count) && entry.count >= 0)
			.map(({ id, count }) => [`${id}/`, count])
	);
}
