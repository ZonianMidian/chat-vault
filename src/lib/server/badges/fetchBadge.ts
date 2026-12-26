import type { ProviderId } from '#lib/providers/index.ts';
import type { Translator } from '#lib/server/i18n.ts';
import type { LateUsage } from '../metadata/usage';
import type { Badge } from '#lib/types/common.ts';

import { resolveProvider } from '#lib/providers/index.ts';
import { fetchGlobalBadgeArchive } from './fetchGlobals';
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
	const entry = getServerProvider(ref.provider);
	if (!entry?.resolveBadge) return ref;

	try {
		const globals = await fetchGlobalBadgeArchive(i18n, undefined, entry.meta);
		return { ...ref, id: await entry.resolveBadge(ref.id, globals) };
	} catch {
		return ref;
	}
}

export async function fetchBadge(
	{ provider, id }: BadgeRef,
	i18n: Translator,
	late?: LateUsage
): Promise<Badge> {
	const entry = getServerProvider(provider);
	if (!entry?.badge) throw new RequestError(400, 'error.provider');

	const globals = await fetchGlobalBadgeArchive(i18n, late, entry.meta);
	const badge = await entry.badge(id, { i18n, globals });
	if (!badge.global) return badge;

	const listed = globals.find(
		(item) =>
			item.provider === provider && item.id === badge.id && item.version === badge.version
	);
	if (listed?.deleted) return { ...badge, deleted: true };
	if (!entry.usage?.globalBadges) return badge;

	// A cached detail can predate the usage counter's response
	const uses = listed?.uses;
	return uses != null && badge.uses !== uses ? { ...badge, uses } : badge;
}
