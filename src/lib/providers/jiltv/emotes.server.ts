import type { EmoteContext } from '#lib/server/providers/context.ts';
import type { JilTVEntry, JilTVEmote, JilTVUser } from './types';

import {
	SUPPORTED_PLATFORMS,
	transformEntries,
	connectionName,
	transformUser,
	entryFields,
	imageFields,
	emoteImage,
	userFields,
	gql
} from './shared.server';
import { CHANNELS_PER_PAGE, type Channels, type Emotes, type Emote } from '#lib/types/common.ts';
import { ProviderError } from '#lib/server/http.ts';
import { compareName } from '#lib/utils/index.ts';

export async function getJilTVGlobalEmotes(): Promise<Emotes[]> {
	const source = '[JilTV] Global Emotes';
	const { globalEmoteSets } = await gql<{
		globalEmoteSets: { id: string; emotes: JilTVEntry[] }[];
	}>(
		source,
		`query GlobalEmotes {
			globalEmoteSets { id emotes { ${entryFields} } }
		}`
	);
	if (!Array.isArray(globalEmoteSets)) throw new ProviderError(source, 502);
	return globalEmoteSets.flatMap((set) =>
		transformEntries(source, set?.emotes).map((emote) => ({ ...emote, setId: set.id }))
	);
}

export async function getJilTVEmote(id: string, ctx: EmoteContext): Promise<Emote> {
	const source = '[JilTV] Emote';
	const { emote } = await gql<{ emote: JilTVEmote | null }>(
		source,
		`query Emote($id: ID!) {
			emote(id: $id) {
				${imageFields}
				createdAt listed private tags channelCount
				owner { ${userFields} }
				attributions { role user { ${userFields} } }
			}
		}`,
		{ id }
	);
	if (emote === null) throw new ProviderError(source, 404);
	if (
		!emote?.id ||
		typeof emote.listed !== 'boolean' ||
		typeof emote.private !== 'boolean' ||
		!Array.isArray(emote.tags) ||
		!Array.isArray(emote.attributions) ||
		!Number.isInteger(emote.channelCount) ||
		!Number.isFinite(Date.parse(emote.createdAt))
	)
		throw new ProviderError(source, 502);
	const artist = emote.attributions.find((item) => item.role === 'ARTIST');
	return {
		id: emote.id,
		name: emote.name,
		provider: 'jiltv',
		source: `https://jiltv.app/emotes/${emote.id}`,
		owner: transformUser(source, emote.owner),
		artist: artist ? transformUser(source, artist.user) : null,
		tags: emote.tags,
		createdAt: new Date(emote.createdAt),
		images: [1, 2, 3, 4].map((scale) => emoteImage(source, emote, scale)),
		approved: emote.listed && !emote.nsfw,
		public: !emote.private,
		animated: emote.animated,
		zero_width: emote.zeroWidth,
		global: !!ctx.global,
		type: ctx.global ? 'GLOBALS' : 'CHANNEL',
		deleted: false,
		channels: { total: emote.channelCount, list: [] }
	};
}

interface JilTVChannels {
	channelCount: number;
	channels: {
		platform: string;
		platformId: string;
		displayName: string;
		owner: JilTVUser;
	}[];
}

export async function getJilTVChannels(id: string, page = 1): Promise<Channels> {
	const source = '[JilTV] Channels';
	// JilTV only exposes the most recent channels via first, with no offset or cursor.
	const first = Math.min(page * CHANNELS_PER_PAGE, 100);
	const { emote } = await gql<{ emote: JilTVChannels | null }>(
		source,
		`query EmoteChannels($id: ID!, $first: Int!) {
			emote(id: $id) {
				channelCount
				channels(first: $first) { platform platformId displayName owner { ${userFields} } }
			}
		}`,
		{ id, first }
	);
	if (emote === null) throw new ProviderError(source, 404);
	if (!Array.isArray(emote?.channels) || !Number.isInteger(emote.channelCount))
		throw new ProviderError(source, 502);
	return {
		total: emote.channelCount,
		list: emote.channels
			.slice((page - 1) * CHANNELS_PER_PAGE, page * CHANNELS_PER_PAGE)
			.filter(({ platform }) => (SUPPORTED_PLATFORMS as readonly string[]).includes(platform))
			.map(({ platform, platformId, displayName, owner }) => {
				const linked = owner.connections.find(
					(connection) =>
						connection.platform === platform && connection.platformId === platformId
				);
				return {
					id: platformId,
					platform: platform.toLowerCase(),
					username:
						(linked && connectionName(linked)) ||
						(platform === 'TWITCH' && compareName(owner.username, displayName)) ||
						displayName ||
						owner.username,
					avatar: linked?.avatarUrl || owner.avatarUrl || ''
				};
			})
	};
}
