import type { ChannelProvider, Channels, Channel, Emotes, Emote } from '#lib/types/common.ts';
import type { STVChannels, STVEmote, STVUser, STVSet } from './types';
import type { EmoteContext } from '#lib/server/providers/context.ts';

import {
	transformSetEmotes,
	setEmoteFields,
	transformUser,
	emoteImage,
	userFields,
	SET_PAGE,
	setName,
	NIL_ID,
	gql
} from './shared.server';
import { CHANNELS_PER_PAGE } from '#lib/types/common.ts';
import { ProviderError } from '#lib/server/http.ts';
import { ulidDate } from '#lib/utils/ids.ts';

export async function get7TVEmote(emoteId: string, ctx: EmoteContext): Promise<Emote> {
	const source = '[7TV] Emote';

	// Separate query: channels are rate-limited, and hitting the limit nulls the whole emote
	const [response, channels] = await Promise.all([
		gql<{ emotes: { emote: STVEmote | null } }>(
			source,
			'Emote',
			`query Emote($id: Id!) {
				emotes {
					emote(id: $id) {
						id
						defaultName
						tags
						deleted
						flags {
							publicListed
							private
							animated
							defaultZeroWidth
						}
						owner {${userFields}
						}
						attribution {
							user {${userFields}
							}
						}
					}
				}
			}`,
			{ id: emoteId }
		),
		get7TVChannels(emoteId).catch((): Channels => ({ total: 0, list: [] }))
	]);
	const data = response.emotes?.emote;

	if (!data) {
		throw new ProviderError(source, 404);
	}

	if (typeof data.defaultName !== 'string' || !data.flags) throw new ProviderError(source, 502);
	const created = ulidDate(emoteId);
	return {
		id: emoteId,
		name: data.defaultName,
		provider: '7tv',
		tags: data.tags ?? [],
		owner: transformUser(data.owner),
		artist: emoteArtist(data),
		images: [1, 2, 3, 4].map((scale) => emoteImage(emoteId, scale)),
		source: `https://7tv.app/emotes/${emoteId}`,
		createdAt: created ? new Date(created) : null,
		approved: data.flags.publicListed,
		type: ctx.global ? 'GLOBALS' : 'CHANNEL',
		public: !data.flags.private,
		animated: data.flags.animated,
		zero_width: data.flags.defaultZeroWidth,
		global: !!ctx.global,
		deleted: !!data.deleted,
		channels
	};
}

export async function get7TVChannels(emoteId: string, page: number = 1): Promise<Channels> {
	const source = '[7TV] Channels';

	const data = (
		await gql<{ emotes: { emote: { channels: STVChannels } | null } }>(
			source,
			'EmoteChannels',
			`query EmoteChannels($id: Id!, $page: Int!, $perPage: Int!) {
				emotes {
					emote(id: $id) {
						channels(page: $page, perPage: $perPage) {
							totalCount
							items {${userFields}
							}
						}
					}
				}
			}`,
			{ id: emoteId, page, perPage: CHANNELS_PER_PAGE }
		)
	).emotes?.emote;

	if (!data) {
		throw new ProviderError(source, 404);
	}

	const { channels } = data;
	if (!Array.isArray(channels?.items) || typeof channels.totalCount !== 'number')
		throw new ProviderError(source, 502);

	return {
		total: channels.totalCount,
		list: channels.items.map(transformUser).filter(Boolean) as Channel[]
	};
}

export async function get7TVGlobalEmotes(): Promise<Emotes[]> {
	const source = '[7TV] Global Emotes';
	const set = (
		await gql<{ emoteSets: { global: STVSet | null } }>(
			source,
			'GlobalEmotes',
			`query GlobalEmotes($perPage: Int!) {
				emoteSets {
					global {
						id
						emotes(page: 1, perPage: $perPage) {
							totalCount
							items {${setEmoteFields}
							}
						}
					}
				}
			}`,
			{ perPage: SET_PAGE }
		)
	).emoteSets?.global;

	if (!set?.emotes) throw new ProviderError(source, 404);
	return transformSetEmotes(set.emotes.items);
}

const v4Platforms = { twitch: 'TWITCH', kick: 'KICK' } as const;

/** Twitch and Kick channels, YouTube channels need v3 (see legacy.server.ts) */
export async function get7TVEmotes(
	userId: string,
	platform: keyof typeof v4Platforms
): Promise<ChannelProvider> {
	const source = '[7TV] User';
	const data = (
		await gql<{
			users: {
				userByConnection:
					| (STVUser & {
							style: { activeEmoteSetId: string | null };
							emoteSets: STVSet[];
					  })
					| null;
			};
		}>(
			source,
			'UserEmotes',
			`query UserEmotes($platform: Platform!, $id: String!, $perPage: Int!) {
				users {
					userByConnection(platform: $platform, platformId: $id) {${userFields}
						style {
							activeEmoteSetId
						}
						emoteSets {
							id
							name
							kind
							emotes(page: 1, perPage: $perPage) {
								totalCount
								items {${setEmoteFields}
								}
							}
						}
					}
				}
			}`,
			{ platform: v4Platforms[platform], id: userId, perPage: SET_PAGE }
		)
	).users?.userByConnection;

	if (!data || data.id === NIL_ID) {
		throw new ProviderError(source, 404);
	}

	if (!Array.isArray(data.emoteSets) || data.emoteSets.some((set) => !set?.id))
		throw new ProviderError(source, 502);

	const owner = transformUser(data);

	return {
		provider: '7tv',
		bots: [],
		sets: data.emoteSets.map((set) => ({
			id: set.id,
			name: setName(set.name),
			subtitle: null,
			tags: [],
			source: `https://7tv.app/emote-sets/${set.id}`,
			provider: '7tv',
			mainSet: set.id === data.style?.activeEmoteSetId,
			owner,
			emotes: transformSetEmotes(set.emotes?.items)
		}))
	};
}

/** 7TV credits artists through `attribution`; the owner is not repeated as one */
function emoteArtist({ attribution, owner }: STVEmote) {
	const credited = attribution?.find(({ user }) => user && user.id !== owner?.id);
	return credited ? transformUser(credited.user) : null;
}
