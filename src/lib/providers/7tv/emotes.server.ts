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
import { CHANNEL_REQUEST_SIZE, CHANNEL_REQUESTS } from './index';
import { CHANNELS_PER_PAGE } from '#lib/types/common.ts';
import { policies, cached } from '#lib/server/cache.ts';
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
		get7TVChannels(emoteId).catch((): Channels => ({ total: 0, list: [], failed: true }))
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

/** One request of the largest size 7TV allows, pages are cut from it so each one costs no request */
function channelRequest(emoteId: string, request: number): Promise<STVChannels> {
	return cached(`source:7tv:channels:${emoteId}:${request}`, policies.list, async () => {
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
				{ id: emoteId, page: request, perPage: CHANNEL_REQUEST_SIZE }
			)
		).emotes?.emote;

		if (!data) throw new ProviderError(source, 404);
		const { channels } = data;
		if (!Array.isArray(channels?.items) || typeof channels.totalCount !== 'number')
			throw new ProviderError(source, 502);
		return channels;
	});
}

/** Pages past `pageLimit` are refused before they get here */
export async function get7TVChannels(emoteId: string, page: number = 1): Promise<Channels> {
	const start = (page - 1) * CHANNELS_PER_PAGE;
	const first = Math.floor(start / CHANNEL_REQUEST_SIZE) + 1;
	const last = Math.min(
		Math.floor((start + CHANNELS_PER_PAGE - 1) / CHANNEL_REQUEST_SIZE) + 1,
		CHANNEL_REQUESTS
	);
	const requests = await Promise.all(
		Array.from({ length: last - first + 1 }, (_, i) => channelRequest(emoteId, first + i))
	);

	// Sliced before dropping invalid users, so they don't shift the pages after them
	const from = start - (first - 1) * CHANNEL_REQUEST_SIZE;
	return {
		total: requests[0].totalCount,
		list: requests
			.flatMap(({ items }) => items)
			.slice(from, from + CHANNELS_PER_PAGE)
			.map(transformUser)
			.filter(Boolean) as Channel[]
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
	return transformSetEmotes(set.emotes.items).map((emote) => ({ ...emote, setId: set.id }));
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
