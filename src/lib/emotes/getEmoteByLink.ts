import type { ProviderId } from '#lib/providers/index.ts';

import { resolveProvider, canonicalId, providers } from '#lib/providers/index.ts';

export interface EmoteMatch {
	provider: ProviderId;
	id: string;
}

const matchesHost = (hostname: string, hosts: string[]): boolean =>
	hosts.some((host) => hostname === host || hostname.endsWith(`.${host}`));

export function getEmoteByLink(text: string): EmoteMatch | null {
	let url: URL;

	try {
		url = new URL(/^[a-z]+:\/\//i.test(text.trim()) ? text.trim() : `https://${text.trim()}`);
	} catch {
		return null;
	}

	const hostname = url.hostname.toLowerCase();

	for (const { id: provider, emoteLinks = [] } of providers) {
		for (const link of emoteLinks) {
			if (!matchesHost(hostname, link.hosts)) continue;

			const id = url.pathname.match(link.path)?.[1];
			if (id) return { provider, id: canonicalId(provider, id) };
		}
	}

	const own = url.pathname.match(/\/emote\/([^/]+)\/(.+?)\/?$/);
	const provider = own && resolveProvider(own[1]);

	return provider && own
		? { provider, id: canonicalId(provider, decodeURIComponent(own[2])) }
		: null;
}

/** Providers that could own a bare emote ID, most likely first */
export function emoteIdCandidates(text: string): EmoteMatch[] {
	const id = text.trim();

	return providers
		.map((meta) => ({ provider: meta.id, score: meta.emoteIdScore?.(id) ?? 0 }))
		.filter(({ score }) => score > 0)
		.sort((a, b) => b.score - a.score)
		.map(({ provider }) => ({ provider, id: canonicalId(provider, id) }));
}
