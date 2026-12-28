import type { ProviderId } from '#lib/providers/index.ts';
import type { Emote } from '#lib/types/common.ts';

import { resolveProvider, canonicalId } from '#lib/providers/index.ts';
import { getOrigins } from '#lib/server/sources/supibot/index.ts';
import { emoteRecord, isRemoved } from '../metadata/records';
import { RequestError } from '#lib/server/http.ts';
import { findSpecialEmote } from './fetchSpecials';
import { findGlobalEmote } from './fetchGlobals';
import { getServerProvider } from '../providers';

export interface EmoteRef {
	provider: ProviderId;
	id: string;
}

export function resolveEmote(provider: string, emoteId: string): EmoteRef {
	const canonical = resolveProvider(provider);
	if (!canonical) throw new RequestError(400, 'error.provider');

	return { provider: canonical, id: canonicalId(canonical, emoteId) };
}

export async function fetchEmote({ provider, id }: EmoteRef): Promise<Emote> {
	const entry = getServerProvider(provider);
	if (!entry) throw new RequestError(400, 'error.provider');

	const [global, special, origins] = await Promise.all([
		findGlobalEmote(id, provider),
		findSpecialEmote(id, provider),
		entry.origins?.context ? getOrigins() : []
	]);

	const record = global || special ? null : await emoteRecord(provider, id);
	const removed = record && isRemoved(record) ? record : null;

	const emote = await entry.emote(id, { global, special, origins, removed });
	const setId = emote.setId ?? global?.setId;
	return {
		...emote,
		...(setId && { setId }),
		...(special && { special: true }),
		...(removed && { deleted: true })
	};
}
