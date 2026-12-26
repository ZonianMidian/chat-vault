import type { GlobalRecord } from '#lib/server/providers/types.ts';
import type { Emotes } from '#lib/types/common.ts';

import { ProviderError, requestJson } from '#lib/server/http.ts';
import SpecialDates from './data/special-emote-dates.json';
import { getTwitchSet } from './emotes.server';
import { config } from '#lib/server/config.ts';
import { emoteImage } from './shared.server';

/** qa_TW_Partner, the account that owns the emotes of events, drops and Hype Trains */
const OWNER_ID = '139075904';
/** Prime Gaming and the two of Turbo, which no channel owns */
const MEMBER_SETS = ['19194', '793', '457'];

interface HelixEmote {
	id: string;
	name: string;
	emote_type: string;
	emote_set_id: string;
	format?: string[];
}

function bundledEmotes(): Emotes[] {
	return Object.entries(SpecialDates as Record<string, GlobalRecord>).flatMap(([id, record]) =>
		record.removedAt || record.removed
			? []
			: {
					id,
					name: record.emoteName ?? id,
					image: emoteImage(id),
					owner: null,
					provider: 'twitch',
					setId: record.setId,
					animated: !!record.animated
				}
	);
}

async function ownedEmotes(): Promise<Emotes[]> {
	const source = '[Twitch] Special Emotes';
	const { clientId, oauth } = config.twitch;

	const { data } = await requestJson<{ data?: HelixEmote[] }>(
		source,
		`https://api.twitch.tv/helix/chat/emotes?broadcaster_id=${OWNER_ID}`,
		{ headers: { 'Client-Id': clientId, Authorization: `Bearer ${oauth}` } }
	);
	if (!data?.length) throw new ProviderError(source, 502);

	return data.map(({ id, name, emote_set_id, format }) => ({
		id,
		name,
		image: emoteImage(id),
		owner: null,
		provider: 'twitch',
		setId: emote_set_id,
		...(format && { animated: format.includes('animated') })
	}));
}

/** Twitch only lists them with a token, without one they are the bundled ones */
export async function getTwitchSpecialEmotes(): Promise<Emotes[]> {
	if (!config.twitch.oauth) return bundledEmotes();

	const [owned, ...sets] = await Promise.all([ownedEmotes(), ...MEMBER_SETS.map(getTwitchSet)]);
	return [
		...sets.flatMap(({ id, emotes }) => emotes.map((emote) => ({ ...emote, setId: id }))),
		...owned
	];
}
