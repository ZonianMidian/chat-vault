import type { ChannelProvider, Channels, Emotes, Emote } from '#lib/types/common.ts';
import type { BTTVChannels, BTTVGlobals, BTTVEmote, BTTVUser } from './types';

import {
	zeroWidthEmotes,
	transformEmotes,
	emoteFlags,
	emoteImage,
	options,
	API
} from './shared.server';
import { ProviderError, requestJson, requestOk } from '#lib/server/http.ts';
import { twitchAvatar } from '#lib/server/sources/twitch/index.ts';
import { compareName } from '#lib/utils/index.ts';
import EmoteAuthor from './data/authors.json';

export async function getBTTVEmote(emoteId: string): Promise<Emote> {
	const source = '[BetterTTV] Emote';
	const data = await requestJson<BTTVEmote>(
		source,
		`${API}/emotes/${encodeURIComponent(emoteId)}`,
		options
	);

	if (!data?.user) {
		throw new ProviderError(source, 404);
	}

	const showArtist = !!data.attribution && data.attribution.toLowerCase() !== data.user.name;
	const [ownerAvatar, artistAvatar] = await Promise.all([
		twitchAvatar({ id: data.user.providerId }),
		showArtist ? twitchAvatar({ login: data.attribution! }) : undefined
	]);

	return {
		id: emoteId,
		name: data.code,
		provider: 'bttv',
		tags: [],
		artist:
			showArtist && data.attribution
				? {
						avatar: artistAvatar,
						source: `https://twitch.tv/${data.user.id}`,
						username: data.attribution,
						platform: 'twitch'
					}
				: null,
		owner: {
			id: data.user.providerId,
			avatar: ownerAvatar,
			source: `https://betterttv.com/users/${data.user.id}`,
			username: compareName(data.user.name, data.user.displayName),
			platform: 'twitch'
		},
		images: [1, 2, 3].map((scale) => emoteImage(emoteId, scale)),
		source: `https://betterttv.com/emotes/${emoteId}`,
		createdAt: data.createdAt,
		approved: data.approvalStatus === 'APPROVED' || data.approvalStatus === 'AUTO_APPROVED',
		type: data.global ? 'GLOBALS' : 'CHANNEL',
		public: data.sharing,
		animated: data.animated,
		zero_width: zeroWidthEmotes.includes(emoteId),
		global: data.global,
		deleted: false,
		channels: await getBTTVChannels(emoteId).catch((): Channels => ({
			total: 0,
			list: [],
			failed: true
		}))
	};
}

export async function getBTTVChannels(
	emoteId: string,
	before: string | null = null
): Promise<Channels> {
	const source = '[BetterTTV] Channels';
	const url = new URL(`${API}/emotes/${encodeURIComponent(emoteId)}/shared`);
	if (before) {
		url.searchParams.append('before', before);
	}

	const res = await requestOk(source, url, options);
	const data: BTTVChannels[] = await res.json().catch(() => null);

	if (!Array.isArray(data)) {
		throw new ProviderError(source, 500);
	}

	return {
		total: Number(res.headers.get('x-total')) || 0,
		list: data.map((item) => ({
			id: item.user.providerId,
			posId: item.id,
			avatar: item.user.avatar,
			username: compareName(item.user.name, item.user.displayName),
			platform: 'twitch'
		}))
	};
}

export async function getBTTVGlobalEmotes(): Promise<Emotes[]> {
	const source = '[BetterTTV] Global Emotes';
	const data = await requestJson<BTTVGlobals[]>(source, `${API}/cached/emotes/global`, options);

	if (!Array.isArray(data)) {
		throw new ProviderError(source, 500);
	}

	return data.map((emote) => ({
		id: emote.id,
		name: emote.code,
		image: emoteImage(emote.id),
		owner: EmoteAuthor[emote.id as keyof typeof EmoteAuthor] || 'NightDev',
		...emoteFlags(emote),
		provider: 'bttv'
	}));
}

export async function getBTTVEmotes(
	userId: string,
	platform: 'twitch' | 'youtube' = 'twitch'
): Promise<ChannelProvider> {
	const source = '[BetterTTV] Emotes';
	const data = await requestJson<BTTVUser>(
		source,
		`${API}/cached/users/${platform}/${encodeURIComponent(userId)}`,
		options
	);

	if (!data) {
		throw new ProviderError(source, 404);
	}

	return {
		provider: 'bttv',
		bots: data.bots || [],
		sets: [
			{
				id: data.id.toString(),
				name: null,
				subtitle: null,
				mainSet: true,
				tags: [],
				source: `https://betterttv.com/users/${data.id}`,
				provider: 'bttv',
				owner: {
					id: userId.toString(),
					username: null,
					source: `https://betterttv.com/users/${data.id}`,
					avatar: data.avatar,
					platform
				},
				emotes: transformEmotes(data)
			}
		]
	};
}
