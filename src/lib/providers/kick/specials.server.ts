import type { Emotes } from '#lib/types/common.ts';

import { ProviderError, requestJson } from '#lib/server/http.ts';
import { createQueue } from '#lib/server/queue.ts';
import { emoteImage } from './shared.server';
import { log } from '#lib/server/logger.ts';

const API = 'https://web.kick.com/api/v1';
const CHANNELS = 30;
const CONCURRENCY = 2;

interface LiveResponse {
	data?: { livestreams?: { channel?: { id?: number } }[] };
}

interface HistoryResponse {
	data?: { messages?: { content?: string }[] };
}

/** The emotes won in reward cases and drops, `[emote:5747938:collectiblesWaiting]` in a message */
const COLLECTIBLE = /\[emote:(\d+):(collectibles[^\]]+)\]/g;

export const specialType = (name: string): string =>
	name.startsWith('collectibles') ? 'COLLECTIONS' : 'LIMITED_TIME';

export function findCollectibles(messages: string[]): Emotes[] {
	const found = new Map<string, string>();
	for (const message of messages) {
		for (const [, id, name] of message.matchAll(COLLECTIBLE)) found.set(id, name);
	}

	return [...found].map(([id, name]) => ({
		id,
		name,
		image: emoteImage(id),
		type: specialType(name),
		owner: null,
		provider: 'kick'
	}));
}

/**
 * Kick only lists the collectibles to signed-in users, so new ones are read from the latest
 * messages of the channels with the most viewers
 */
export async function getKickSpecialEmotes(): Promise<Emotes[]> {
	const source = '[Kick] Collectibles';
	const live = await requestJson<LiveResponse>(
		source,
		`${API}/livestreams?limit=${CHANNELS}&sort=viewer_count_desc`
	);
	const channels = (live.data?.livestreams ?? []).flatMap(({ channel }) => channel?.id ?? []);
	if (!channels.length) throw new ProviderError(source, 502);

	const slot = createQueue(CONCURRENCY);
	let limited = false;
	const read = async (id: number): Promise<HistoryResponse | null> => {
		if (limited) return null;
		try {
			return await requestJson<HistoryResponse>(source, `${API}/chat/${id}/history`);
		} catch (err) {
			limited ||= err instanceof ProviderError && err.status === 429;
			log.debug('Kick', `Could not read the chat of ${id}`, err);
			return null;
		}
	};
	const histories = await Promise.all(channels.map((id) => slot(() => read(id))));

	if (!histories.some(Boolean)) throw new ProviderError(source, 502);

	return findCollectibles(
		histories.flatMap((history) =>
			(history?.data?.messages ?? []).flatMap(({ content }) => content ?? [])
		)
	);
}
