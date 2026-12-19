import type { ProviderMeta } from './types';

import { loadProviders, indexAliases } from './registry';

/**
 * A provider ID. IDs come from the folders found at build time, so they can't be a literal union,
 * values from URLs go through `resolveProvider`.
 */
export type ProviderId = string;

/** Every `<id>/index.ts`, the server side lives in `<id>/index.server.ts` */
export const providers: readonly ProviderMeta[] = loadProviders(
	import.meta.glob<{ default?: ProviderMeta }>('./*/index.ts', { eager: true })
);

const byId = new Map(providers.map((meta) => [meta.id, meta]));
const aliases = indexAliases(providers);

export const getProvider = (id: string): ProviderMeta | null => byId.get(id) ?? null;

/** Accepts any ID or alias, in any case */
export const resolveProvider = (name: string): ProviderId | null =>
	aliases.get(name.toLowerCase()) ?? null;

export const canonicalId = (provider: string, id: string): string =>
	byId.get(provider)?.canonicalId?.(id) ?? id;

export const baseEmoteId = (provider: string, id: string): string =>
	byId.get(provider)?.baseEmoteId?.(id) ?? id;

export const providerName = (id: string): string => byId.get(id)?.name ?? id;

export function formatProviders(locale: string, ids?: readonly ProviderId[]): string {
	const names = ids ? ids.map(providerName) : providers.map(({ name }) => name);
	return new Intl.ListFormat(locale).format(names);
}

/** Values for strings that name streaming platforms and chat extensions separately */
export const providerKinds = (locale: string) => ({
	platforms: formatProviders(locale, idsOf('platform')),
	extensions: formatProviders(locale, idsOf('extension'))
});

const idsOf = (kind: 'platform' | 'extension') =>
	providers.filter((meta) => meta.kind === kind).map(({ id }) => id);

export const providerLogo = (id: string): string => byId.get(id)?.logo ?? `/logos/${id}.svg`;

export const sortedBy = <T>(list: readonly T[], key: (item: T) => number | undefined): T[] =>
	list
		.filter((item) => key(item) !== undefined)
		.sort((a, b) => (key(a) as number) - (key(b) as number));
