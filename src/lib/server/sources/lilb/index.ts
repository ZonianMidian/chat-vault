import type { UsageCounts } from '#lib/server/providers/types.ts';

import { ProviderError, requestJson } from '#lib/server/http.ts';
import { policies, cached } from '#lib/server/cache.ts';

type Cosmetic = 'badge' | 'paint';

const label = (kind: Cosmetic) => (kind === 'badge' ? 'Badge' : 'Paint');

function cosmeticLogins(kind: Cosmetic, id: string): Promise<string[]> {
	return cached(`source:lilb:${kind}:${id}`, policies.list, async () => {
		const source = `[LilB] 7TV ${label(kind)} Users`;
		const data = await requestJson<{ users: string[] }>(
			source,
			`https://api.lilb.dev/cosmetic/${kind}/${encodeURIComponent(id)}`
		);
		if (!Array.isArray(data?.users)) throw new ProviderError(source, 502);
		// Large cosmetics list fewer logins than ownerCount. Only the listed users can be paged
		return [
			...new Set(
				data.users
					.filter((login) => typeof login === 'string' && /^\w{1,25}$/.test(login))
					.map((login) => login.toLowerCase())
			)
		];
	});
}

async function cosmeticOwners(kind: Cosmetic, keyOf: (id: string) => string): Promise<UsageCounts> {
	const source = `[LilB] 7TV ${label(kind)} Owners`;
	const data = await requestJson<Record<`${Cosmetic}s`, { id: string; count: number }[]>>(
		source,
		'https://api.lilb.dev/cosmetic/owners'
	);
	const list = data?.[`${kind}s`];
	if (!Array.isArray(list)) throw new ProviderError(source, 502);

	return Object.fromEntries(
		list
			.filter((entry) => entry?.id && Number.isSafeInteger(entry.count) && entry.count >= 0)
			.map(({ id, count }) => [keyOf(id), count])
	);
}

export const get7TVBadgeLogins = (id: string) => cosmeticLogins('badge', id);

export const get7TVPaintLogins = (id: string) => cosmeticLogins('paint', id);

export const get7TVBadgeOwners = () => cosmeticOwners('badge', (id) => `${id}/`);

export const get7TVPaintOwners = () => cosmeticOwners('paint', (id) => id);
