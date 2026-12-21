import type { ChannelProvider, Emotes, User } from '#lib/types/common.ts';
import type { STVLegacyUser } from './types';

import { emoteImage, setName, GQL_V3, NIL_ID, gql } from './shared.server';
import { ProviderError } from '#lib/server/http.ts';
import { compareName } from '#lib/utils/index.ts';
import { ulidDate } from '#lib/utils/ids.ts';

/** Emote flags that mark it as zero-width in v3 */
const isZeroWidth = (flags: number | undefined): boolean => flags === 256 || flags === 257;

/** 7TV v4 has no YouTube platform, so YouTube channels are still looked up with v3 */
export async function get7TVYouTubeEmotes(channelId: string): Promise<ChannelProvider> {
	const source = '[7TV] User';

	const data = (
		await gql<{ userByConnection: STVLegacyUser | null }>(
			source,
			'Emotes',
			`query Emotes($id: String!, $platform: ConnectionPlatform!) {
				userByConnection(id: $id, platform: $platform) {
					id
					username
					display_name
					avatar_url
					connections {
						id
						platform
						username
						display_name
						emote_set_id
					}
					emote_sets {
						id
						name
						emotes {
							id
							name
							flags
							data {
								flags
								animated
								listed
								owner {
									id
									username
									display_name
								}
							}
						}
					}
				}
			}`,
			{ id: channelId, platform: 'YOUTUBE' },
			GQL_V3
		)
	).userByConnection;

	if (!data || data.id === NIL_ID) throw new ProviderError(source, 404);
	if (!Array.isArray(data.connections) || !Array.isArray(data.emote_sets))
		throw new ProviderError(source, 502);

	const youtube = data.connections.find((conn) => conn.platform === 'YOUTUBE');
	const owner: User = {
		id: youtube?.id ?? channelId,
		avatar: data.avatar_url,
		username: youtube
			? compareName(youtube.username, youtube.display_name)
			: compareName(data.username, data.display_name),
		platform: 'youtube',
		source: `https://7tv.app/users/${data.id}`
	};

	return {
		provider: '7tv',
		bots: [],
		sets: data.emote_sets.map((set) => ({
			id: set.id,
			name: setName(set.name),
			subtitle: null,
			tags: [],
			source: `https://7tv.app/emote-sets/${set.id}`,
			provider: '7tv',
			mainSet: set.id === youtube?.emote_set_id,
			owner,
			emotes: (set.emotes ?? []).map((emote): Emotes => ({
				id: emote.id,
				name: emote.name,
				image: emoteImage(emote.id),
				owner:
					emote.data.owner && emote.data.owner.id !== NIL_ID
						? compareName(emote.data.owner.username, emote.data.owner.display_name)
						: null,
				zero_width: isZeroWidth(emote.data.flags),
				...(typeof emote.data.animated === 'boolean' && {
					animated: emote.data.animated
				}),
				...(typeof emote.data.listed === 'boolean' && {
					approved: emote.data.listed
				}),
				createdAt: ulidDate(emote.id),
				provider: '7tv'
			}))
		}))
	};
}
