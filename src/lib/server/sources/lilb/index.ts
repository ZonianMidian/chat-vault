import type { UsageCounts } from '#lib/server/providers/types.ts';

import { ProviderError, requestJson } from '#lib/server/http.ts';
import { policies, cached } from '#lib/server/cache.ts';

type Cosmetic = 'badge' | 'paint';

interface Service {
	name: string;
	path: string;
}

interface Owned {
	id: string;
	count: number;
}

interface ProBadge extends Owned {
	tier: number;
}

const API = 'https://api.lilb.dev';
const sevenTV: Service = { name: '7TV', path: 'cosmetic' };
const betterTTV: Service = { name: 'BetterTTV', path: 'bttv' };

const label = (kind: Cosmetic) => (kind === 'badge' ? 'Badge' : 'Paint');

const cosmeticUserIds =
	({ name, path }: Service, kind: Cosmetic) =>
	(
		id: string,
		offset: number,
		limit: number,
		onFetch?: () => void
	): Promise<{ total: number; entries: number; ids: string[] }> =>
		cached(`source:lilb:${path}:${kind}:${id}:${offset}:${limit}`, policies.list, async () => {
			onFetch?.();
			const source = `[LilB] ${name} ${label(kind)} Users`;
			const params = new URLSearchParams({ limit: String(limit), offset: String(offset) });
			const data = await requestJson<{ ownerCount: number; users: string[] }>(
				source,
				`${API}/${path}/${kind}/${encodeURIComponent(id)}?${params}`
			);
			if (!Array.isArray(data?.users) || !Number.isSafeInteger(data.ownerCount)) {
				throw new ProviderError(source, 502);
			}

			// More users than `limit` means the endpoint ignored the paging and sent the whole list
			const users =
				data.users.length > limit ? data.users.slice(offset, offset + limit) : data.users;
			const ids = users.filter((user) => typeof user === 'string' && /^\d{1,20}$/.test(user));
			return { total: data.ownerCount, entries: users.length, ids: [...new Set(ids)] };
		});

/** Badges and paints come in one response, shared by whoever needs either */
const cosmeticOwners = ({ name, path }: Service) =>
	cached(`source:lilb:${path}:owners`, policies.globals, async () => {
		const source = `[LilB] ${name} Owners`;
		const data = await requestJson<{ badges: Owned[]; paints: Owned[] }>(
			source,
			`${API}/${path}/owners`
		);
		if (!Array.isArray(data?.badges) || !Array.isArray(data.paints)) {
			throw new ProviderError(source, 502);
		}

		const valid = (entry: Owned) =>
			entry?.id && Number.isSafeInteger(entry.count) && entry.count >= 0;
		return { badges: data.badges.filter(valid), paints: data.paints.filter(valid) };
	});

const countsBy = (list: Owned[], keyOf = (id: string) => id): UsageCounts =>
	Object.fromEntries(list.map(({ id, count }) => [keyOf(id), count]));

export const get7TVBadgeUserIds = cosmeticUserIds(sevenTV, 'badge');
export const get7TVPaintUserIds = cosmeticUserIds(sevenTV, 'paint');
export const getBTTVBadgeUserIds = cosmeticUserIds(betterTTV, 'badge');
export const getBTTVPaintUserIds = cosmeticUserIds(betterTTV, 'paint');

export const get7TVBadgeOwners = async () =>
	countsBy((await cosmeticOwners(sevenTV)).badges, (id) => `${id}/`);

export const get7TVPaintOwners = async () => countsBy((await cosmeticOwners(sevenTV)).paints);

export const getBTTVPaintOwners = async () => countsBy((await cosmeticOwners(betterTTV)).paints);

/** Every BetterTTV Pro badge, which BetterTTV itself only exposes on the users who wear one */
export async function getBTTVProBadges(): Promise<ProBadge[]> {
	const { badges } = await cosmeticOwners(betterTTV);
	return (badges as ProBadge[])
		.filter(({ id, tier }) => /^[\w-]+$/.test(id) && Number.isSafeInteger(tier) && tier > 0)
		.sort((a, b) => a.tier - b.tier);
}
