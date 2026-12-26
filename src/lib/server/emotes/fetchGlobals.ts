import type { Emotes } from '#lib/types/common.ts';

import { withRecordedMotion, inRecordOrder, removedEmotes } from '../metadata/records';
import { withEmoteMotion } from '#lib/server/metadata/files.ts';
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
			.then((emotes) => withRecordedMotion(provider, emotes))
			.then((emotes) => withEmoteMotion(provider, emotes)),
		globalDates('globalEmotes', [provider])
	]);

	return withEmoteDates(emotes, dates).map(withoutChannelCount);
}

export function fetchAllGlobalEmotes(): Promise<Emotes[]> {
	return collectGlobals('Global Emotes', ({ id }) => fetchGlobalEmotes(id));
}

/** The global emotes and the ones each provider has removed, in the order of the records */
export function fetchGlobalEmoteArchive(): Promise<Emotes[]> {
	return collectGlobals('Global Emotes', async ({ id }) => {
		const emotes = await fetchGlobalEmotes(id);
		const removed = await withEmoteMotion(id, await removedEmotes(id, emotes));
		const all = [...emotes, ...removed];
		return inRecordOrder('emotes', id, all, (emote) => emote.id);
	});
}

export async function findGlobalEmote(emoteId: string, provider: string): Promise<Emotes | null> {
	try {
		const emotes = await getServerProvider(provider)?.globalEmotes();
		const emote = emotes?.find((item) => item.id === emoteId);
		return emote ? (await withRecordedMotion(provider, [emote]))[0] : null;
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
