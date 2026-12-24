import type { ProviderId } from '#lib/providers/index.ts';
import type { Set } from '#lib/types/common.ts';

import { resolveProvider, canonicalId } from '#lib/providers/index.ts';
import { type LateUsage, withSetUsage } from '../metadata/usage';
import { withEmoteDates, globalDates } from '../metadata/dates';
import { isGlobalSet } from '../emotes/fetchGlobals';
import { RequestError } from '#lib/server/http.ts';
import { getServerProvider } from '../providers';

export interface SetRef {
	provider: ProviderId;
	id: string;
}

export function resolveSet(provider: string, setId: string): SetRef {
	const canonical = resolveProvider(provider);
	if (!canonical || !getServerProvider(canonical)?.set) {
		throw new RequestError(400, 'error.provider');
	}

	return { provider: canonical, id: canonicalId(canonical, setId) };
}

/** With `late`, counts that miss their deadline are streamed to the page */
export async function fetchSet({ provider, id }: SetRef, late?: LateUsage): Promise<Set> {
	const entry = getServerProvider(provider);
	const fetcher = entry?.set;
	if (!fetcher) throw new RequestError(400, 'error.provider');

	const [set, inGlobals, dates] = await Promise.all([
		fetcher(id),
		isGlobalSet(id, provider),
		id === entry.dates?.globalSet ? globalDates('globalEmotes', [provider]) : null
	]);

	return withSetUsage(
		{
			...set,
			global: set.global || inGlobals,
			emotes: withEmoteDates(set.emotes, dates)
		},
		undefined,
		late
	);
}
