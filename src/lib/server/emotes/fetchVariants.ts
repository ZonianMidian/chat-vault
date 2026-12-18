import type { Variant, Emote } from '#lib/types/common.ts';

import { getServerProvider } from '../providers';
import { log } from '../logger';

export async function fetchVariants(emote: Emote): Promise<Variant[]> {
	try {
		return (await getServerProvider(emote.provider)?.variants?.(emote)) ?? [];
	} catch (err) {
		log.error('Emote', `Could not get the variants of ${emote.provider}/${emote.id}`, err);
		return [];
	}
}
