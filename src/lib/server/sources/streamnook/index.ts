import { ProviderError, requestJson } from '#lib/server/http.ts';

interface ProBadge {
	id: string;
	url: string;
	tier: number;
}

/** BetterTTV only exposes the Pro badge worn by a specific user. StreamNook collects them */
export async function getProBadges(): Promise<ProBadge[]> {
	const source = '[StreamNook] BetterTTV Pro Badges';
	const data = await requestJson<{ badges: ProBadge[] }>(
		source,
		'https://streamnook.app/api/v1/bttv-pro/badges'
	);
	if (!Array.isArray(data?.badges)) throw new ProviderError(source, 502);

	return data.badges
		.filter(
			(badge) =>
				badge?.id &&
				/^[\w-]+$/.test(badge.id) &&
				/^https:\/\/cdn\.betterttv\.net\/badges\/pro\/[\w-]+\.webp$/.test(badge.url) &&
				Number.isSafeInteger(badge.tier) &&
				badge.tier > 0
		)
		.sort((a, b) => a.tier - b.tier);
}
