import type { Emotes, Extras, Emote } from '#lib/types/common.ts';
import type { Data } from '../sources/supibot/types';

import { getProvider, baseEmoteId } from '#lib/providers/index.ts';
import { globalRecords, isRemoved } from '../metadata/records';
import { getServerProvider } from '../providers';
import { getOrigins } from '../sources/supibot';
import { log } from '#lib/server/logger.ts';

const referencePattern = /\[([^\]]+)\]\(([^)]+)\)/g;

export function emptyExtras(): Extras {
	return {
		createdAt: null,
		deletedAt: null,
		artist: null,
		image: null,
		tier: null,
		cost: null,
		type: null,
		related: { total: 0, list: [] },
		origin: []
	};
}

function applyOrigin(result: Extras, origins: Data[], item: Data, artists: string | null): void {
	if (item.emoteAdded && !result.createdAt) {
		result.createdAt = new Date(item.emoteAdded);
	}
	if (item.emoteDeleted && !result.deletedAt) {
		result.deletedAt = new Date(item.emoteDeleted);
	}

	result.type = item.origin;

	if (item.origin === 'BITS_BADGE_TIERS') {
		result.cost = item.tier;
	} else if (item.origin === 'SUBSCRIPTIONS') {
		result.tier = item.tier;
	}

	const profile = artists && getProvider(artists)?.channel?.url;
	if (profile && item.artist) {
		result.artist = { username: item.artist, source: profile(item.artist), platform: artists };
	}

	result.image = item.url;

	const byId = new Map(origins.map((origin) => [String(origin.ID), origin]));

	const mentionedIds = new Set<string>();
	for (const text of [item.text, item.notes]) {
		for (const match of text?.matchAll(referencePattern) ?? []) {
			mentionedIds.add(match[2]);
		}
	}

	const reference = `](${item.ID})`;
	const related: Emotes[] = origins
		.filter(
			(other) =>
				other.ID !== item.ID &&
				!!other.emoteID &&
				(mentionedIds.has(String(other.ID)) ||
					other.text?.includes(reference) ||
					other.notes?.includes(reference) ||
					other.name.toLowerCase() === item.name.toLowerCase())
		)
		.map((other) => ({
			id: other.emoteID as string,
			provider: other.type,
			image: other.url,
			owner: other.artist || null,
			name: other.name
		}));

	result.related = { total: related.length, list: related };

	const linkReferences = (text: string): string =>
		text.replace(referencePattern, (match, name, id) => {
			const target = byId.get(String(id));
			if (!target?.emoteID) return match;

			return `**${name} [[![Emote](https://supinic.com/api/data/origin/image/${id})](/emote/${target.type}/${target.emoteID})]**`;
		});

	result.origin.push({
		source: `https://supinic.com/data/origin/detail/${item.ID}`,
		provider: 'Supibot',
		text: linkReferences(item.text ?? ''),
		notes: item.notes ? linkReferences(item.notes) : null,
		artist: item.reporter || null
	});
}

async function buildExtras(emote: Emote): Promise<Extras> {
	const result = emptyExtras();
	const { provider, name } = emote;
	const entry = getServerProvider(provider);
	const emoteId = baseEmoteId(provider, emote.id);

	const [globals, specials, origins, info] = await Promise.all([
		globalRecords('emotes', provider),
		globalRecords('specials', provider),
		getOrigins(),
		entry?.extras?.emote?.(emote, emoteId).catch((err: unknown) => {
			log.error('Emote', `Could not get the history of ${provider}/${emote.id}`, err);
			return null;
		})
	]);

	const record = globals?.[emoteId] ?? specials?.[emoteId];
	result.createdAt = record?.addedAt ? new Date(record.addedAt) : null;
	result.deletedAt = record?.removedAt ? new Date(record.removedAt) : null;

	if (info) {
		result.createdAt ??= info.createdAt;
		result.deletedAt ??= info.deletedAt;
		if (info.origin) result.origin.push(info.origin);
	}

	let matchedItem = origins.find((item) => item.emoteID === emoteId && item.type === provider);

	if (!matchedItem && !entry?.origins?.exact) {
		matchedItem = origins.find((item) => item.name?.toLowerCase() === name?.toLowerCase());
	}

	if (matchedItem) {
		applyOrigin(result, origins, matchedItem, entry?.origins?.artists ? provider : null);
	}

	// Other sources can still list the removal of an emote that came back
	if (record && !isRemoved(record)) result.deletedAt = null;

	return result;
}

export async function fetchExtras(emote: Emote): Promise<Extras> {
	try {
		return await buildExtras(emote);
	} catch (err) {
		log.error('Emote', `Could not get the extras of ${emote.provider}/${emote.id}`, err);
		return emptyExtras();
	}
}
