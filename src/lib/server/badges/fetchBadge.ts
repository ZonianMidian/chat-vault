import type { ProviderId } from '#lib/providers/index.ts';
import type { Translator } from '#lib/server/i18n.ts';
import type { Badge } from '#lib/types/common.ts';

import { resolveProvider } from '#lib/providers/index.ts';
import { fetchAllGlobalBadges } from './fetchGlobals';
import { RequestError } from '#lib/server/http.ts';
import { getServerProvider } from '../providers';

export interface BadgeRef {
	provider: ProviderId;
	id: string;
}

export function resolveBadge(provider: string, badgeId: string): BadgeRef {
	const canonical = resolveProvider(provider);
	if (!canonical || !getServerProvider(canonical)?.badge) {
		throw new RequestError(400, 'error.provider');
	}

	return { provider: canonical, id: badgeId };
}

export async function canonicalBadge(ref: BadgeRef, i18n: Translator): Promise<BadgeRef> {
	const resolver = getServerProvider(ref.provider)?.resolveBadge;
	if (!resolver) return ref;

	try {
		return { ...ref, id: await resolver(ref.id, await fetchAllGlobalBadges(i18n)) };
	} catch {
		return ref;
	}
}

export async function fetchBadge({ provider, id }: BadgeRef, i18n: Translator): Promise<Badge> {
	const fetcher = getServerProvider(provider)?.badge;
	if (!fetcher) throw new RequestError(400, 'error.provider');

	return fetcher(id, { i18n, globals: await fetchAllGlobalBadges(i18n) });
}
