import type { UsageCounts } from '#lib/server/providers/types.ts';

import { ProviderError, requestJson } from '#lib/server/http.ts';
import { policies, cached } from '#lib/server/cache.ts';

type Cosmetic = 'badge' | 'paint';

const label = (kind: Cosmetic) => (kind === 'badge' ? 'Badge' : 'Paint');

function cosmeticUserIds(
	kind: Cosmetic,
	id: string,
	offset: number,
	limit: number,
	onFetch?: () => void
): Promise<{ total: number; entries: number; ids: string[] }> {
	return cached(`source:lilb:${kind}:${id}:${offset}:${limit}`, policies.list, async () => {
		onFetch?.();
		const source = `[LilB] 7TV ${label(kind)} Users`;
		const params = new URLSearchParams({ limit: String(limit), offset: String(offset) });
		const data = await requestJson<{ ownerCount: number; users: string[] }>(
			source,
			`https://api.lilb.dev/cosmetic/${kind}/${encodeURIComponent(id)}?${params}`
		);
		if (!Array.isArray(data?.users) || !Number.isSafeInteger(data.ownerCount)) {
			throw new ProviderError(source, 502);
		}

		const ids = data.users.filter(
			(user) => typeof user === 'string' && /^\d{1,20}$/.test(user)
		);
		return { total: data.ownerCount, entries: data.users.length, ids: [...new Set(ids)] };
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

export const get7TVBadgeUserIds = (
	id: string,
	offset: number,
	limit: number,
	onFetch?: () => void
) => cosmeticUserIds('badge', id, offset, limit, onFetch);

export const get7TVPaintUserIds = (
	id: string,
	offset: number,
	limit: number,
	onFetch?: () => void
) => cosmeticUserIds('paint', id, offset, limit, onFetch);

export const get7TVBadgeOwners = () => cosmeticOwners('badge', (id) => `${id}/`);

export const get7TVPaintOwners = () => cosmeticOwners('paint', (id) => id);
