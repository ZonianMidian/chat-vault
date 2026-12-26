import type { Emotes } from '#lib/types/common.ts';

import { availableEmotes, inRecordOrder, removedEmotes } from '../metadata/records';
import { withEmoteMotion } from '#lib/server/metadata/files.ts';
import { collectGlobals } from '../providers/globals';
import { withEmoteDates } from '../metadata/dates';
import { getServerProvider } from '../providers';
import { RequestError } from '../http';
import { log } from '../logger';

const KIND = 'specials';

/** The records complete a partial list, and replace one the provider does not answer */
async function readSpecialEmotes(provider: string): Promise<Emotes[]> {
	const entry = getServerProvider(provider);
	if (!entry) throw new RequestError(400, 'error.provider');
	if (!entry.specialEmotes) return [];

	const recorded = await availableEmotes(provider, KIND);
	let live: Emotes[];
	try {
		live = await entry.specialEmotes();
	} catch (err) {
		if (!recorded.length) throw err;
		log.debug('Special Emotes', `${provider} is unavailable, using its records`, err);
		return recorded;
	}

	const known = new Map(recorded.map((emote) => [emote.id, emote]));
	const emotes = live.map((emote): Emotes => {
		const record = known.get(emote.id);
		const type = record?.type ?? emote.type;
		return { ...emote, ...(type && { type }), animated: emote.animated ?? record?.animated };
	});

	if (entry.dates?.partial?.includes(KIND)) {
		const listed = new Set(live.map(({ id }) => id));
		emotes.push(...recorded.filter(({ id }) => !listed.has(id)));
	}

	return withEmoteDates(emotes);
}

export const fetchSpecialEmotes = async (provider: string): Promise<Emotes[]> =>
	withEmoteMotion(provider, await readSpecialEmotes(provider));

export function fetchAllSpecialEmotes(): Promise<Emotes[]> {
	return collectGlobals('Special Emotes', ({ id }) => fetchSpecialEmotes(id));
}

/** The special emotes and the ones each provider has removed, in the order of the records */
export function fetchSpecialEmoteArchive(): Promise<Emotes[]> {
	return collectGlobals('Special Emotes', async ({ id }) => {
		const emotes = await fetchSpecialEmotes(id);
		const removed = await withEmoteMotion(id, await removedEmotes(id, emotes, KIND));
		const all = [...emotes, ...removed];
		return inRecordOrder(KIND, id, all, (emote) => emote.id);
	});
}

export async function findSpecialEmote(emoteId: string, provider: string): Promise<Emotes | null> {
	try {
		const emotes = await readSpecialEmotes(provider);
		return emotes.find((item) => item.id === emoteId) ?? null;
	} catch {
		return null;
	}
}
