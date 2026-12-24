import type { Emotes } from '#lib/types/common.ts';

import { withImageMotion } from '#lib/server/metadata/files.ts';
import { withEmoteDates, globalDates } from '../metadata/dates';
import { withoutChannelCount } from '../metadata/usage';
import { collectGlobals } from '../providers/globals';
import { getServerProvider } from '../providers';
import { RequestError } from '../http';

export async function fetchGlobalEmotes(provider: string): Promise<Emotes[]> {
	const entry = getServerProvider(provider);
	if (!entry) throw new RequestError(400, 'error.provider');

	const [emotes, dates] = await Promise.all([
		entry
			.globalEmotes()
			.then((emotes) =>
				entry.meta.detectMotion?.includes('emote') ? withImageMotion(emotes) : emotes
			),
		globalDates('globalEmotes', [provider])
	]);

	return withEmoteDates(emotes, dates).map(withoutChannelCount);
}

export function fetchAllGlobalEmotes(): Promise<Emotes[]> {
	return collectGlobals('Global Emotes', ({ id }) => fetchGlobalEmotes(id));
}

export async function findGlobalEmote(emoteId: string, provider: string): Promise<Emotes | null> {
	try {
		const emotes = await getServerProvider(provider)?.globalEmotes();
		return emotes?.find((item) => item.id === emoteId) ?? null;
	} catch {
		return null;
	}
}

export async function isGlobalSet(setId: string, provider: string): Promise<boolean> {
	try {
		const emotes = await getServerProvider(provider)?.globalEmotes();
		return !!emotes?.some((item) => item.setId === setId);
	} catch {
		return false;
	}
}
