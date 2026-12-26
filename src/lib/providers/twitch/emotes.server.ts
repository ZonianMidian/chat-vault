import type { Emotes, Emote, User, Set } from '#lib/types/common.ts';
import type { EmoteContext } from '#lib/server/providers/context.ts';
import type { TwitchEmote, TwitchUser, TwitchSet } from './types';

import { twitchAvatar, userQuery, twitchGql } from '#lib/server/sources/twitch/index.ts';
import { findOrigin } from '#lib/server/sources/supibot/index.ts';
import { ProviderError, requestJson } from '#lib/server/http.ts';
import { emoteImage, TWITCH_ID } from './shared.server';
import { EMOTE_SET, EMOTE } from './queries.server';
import { compareName } from '#lib/utils/index.ts';
import { log } from '#lib/server/logger.ts';
import ImageData from './data/images.json';

const IVR = 'https://api.ivr.fi/v2/twitch';

interface GqlUser {
	id: string;
	login: string;
	displayName: string;
	profileImageURL?: string;
}

interface GqlEmote {
	id: string;
	setID: string;
	assetType: TwitchEmote['emoteAssetType'];
	state: TwitchEmote['emoteState'];
	text: string;
	subscriptionTier: string | null;
	type: TwitchEmote['emoteType'];
	owner: GqlUser | null;
	artist: GqlUser | null;
	bitsBadgeTierSummary: { threshold: number } | null;
}

/** IVR field names, which PotatBotat also uses */
interface EmoteData extends TwitchEmote {
	ownerAvatar?: string;
	artistAvatar?: string;
}

const tierNumber = (tier: string | null | undefined): number | undefined =>
	Number(tier?.replace(/^TIER_/, '')) || undefined;

async function emoteFromTwitch(emoteId: string): Promise<EmoteData> {
	const source = '[Twitch] Emote';
	const data = (await twitchGql<{ emote: GqlEmote | null }>(source, EMOTE, { id: emoteId }))
		.emote;

	if (!data) throw new ProviderError(source, 404);
	if (typeof data.text !== 'string' || !data.text) throw new ProviderError(source, 502);

	return {
		emoteID: data.id,
		emoteCode: data.text,
		emotePrefix: '',
		emoteSuffix: '',
		emoteURL: emoteImage(data.id, '1.0'),
		emoteSetID: data.setID,
		emoteAssetType: data.assetType,
		emoteState: data.state,
		emoteType: data.type,
		emoteTier: tierNumber(data.subscriptionTier),
		emoteBitCost: data.bitsBadgeTierSummary?.threshold,
		channelID: data.owner?.id,
		channelLogin: data.owner?.login,
		channelName: data.owner?.displayName,
		ownerAvatar: data.owner?.profileImageURL,
		artist: data.artist,
		artistAvatar: data.artist?.profileImageURL
	};
}

async function emoteFromPotat(emoteId: string): Promise<EmoteData> {
	const source = '[PotatBotat] Emote';
	const data = (
		await requestJson<{ data?: TwitchEmote[] }>(
			source,
			`https://api.potat.app/twitch/emotes?id=${encodeURIComponent(emoteId)}`
		)
	)?.data?.[0];

	if (!data) throw new ProviderError(source, 404);
	if (typeof data.emoteCode !== 'string' || !data.emoteCode) throw new ProviderError(source, 502);

	const [ownerAvatar, artistAvatar] = await Promise.all([
		data.channelID ? twitchAvatar({ id: data.channelID }) : undefined,
		data.artist?.id ? twitchAvatar({ id: data.artist.id }) : undefined
	]);
	return { ...data, ownerAvatar, artistAvatar };
}

/** Unlike sets, also falls back on a 404: PotatBotat keeps emotes Twitch removed */
async function getEmoteData(emoteId: string): Promise<EmoteData> {
	try {
		return await emoteFromTwitch(emoteId);
	} catch (err) {
		if (!(err instanceof ProviderError && err.status === 404))
			log.warn('Twitch', `Emote ${emoteId} failed on Twitch, asking PotatBotat`, err);
		try {
			return await emoteFromPotat(emoteId);
		} catch {
			throw err;
		}
	}
}

async function withIvrFallback<T>(
	label: string,
	primary: () => Promise<T>,
	fallback: () => Promise<T>
): Promise<T> {
	try {
		return await primary();
	} catch (err) {
		if (err instanceof ProviderError && err.status === 404) throw err;
		log.warn('Twitch', `${label} failed on Twitch, asking IVR`, err);
		return fallback();
	}
}

export async function getTwitchEmote(emoteId: string, ctx: EmoteContext): Promise<Emote> {
	const data = await getEmoteData(emoteId);

	let userName;
	let userId;
	let ownerAvatar = data.ownerAvatar;
	if (
		data.emoteSetID === '0' ||
		(!data.channelID && (data.emoteType === 'GLOBALS' || ctx.special || ctx.removed))
	) {
		userName = 'Twitch';
		userId = TWITCH_ID;
		ownerAvatar = await twitchAvatar({ id: TWITCH_ID });
	} else {
		userName = compareName(data.channelLogin ?? null, data.channelName ?? null);
		userId = data.channelID;
	}

	const matchedItem = findOrigin(ctx.origins, emoteId, 'twitch');

	const images =
		(ImageData as Record<string, string[]>)[emoteId] ??
		(matchedItem
			? matchedItem.url?.includes('i.ivr.fi')
				? [1, 2, 3].map((n) => matchedItem.url.replace('_3x.', `_${n}x.`))
				: matchedItem.url?.includes('i.imgur.com')
					? [matchedItem.url]
					: null
			: null);

	let altImage: string | null = null;
	if (emoteId.match(/_[A-Z]{2}$/)) {
		altImage = findOrigin(ctx.origins, emoteId.slice(0, -3), 'twitch')?.url ?? null;
	}

	const artist = data.artist ? compareName(data.artist.login, data.artist.displayName) : null;

	return {
		id: emoteId,
		name: data.emoteCode,
		provider: 'twitch',
		tags: [],
		artist:
			data.artist && artist
				? {
						id: data.artist.id,
						avatar: data.artistAvatar,
						source: `https://twitch.tv/${artist}`,
						username: artist,
						platform: 'twitch'
					}
				: null,
		owner: userId
			? {
					id: userId,
					avatar: ownerAvatar,
					source: `https://twitch.tv/${userName}`,
					platform: 'twitch',
					username: userName ?? ''
				}
			: null,
		images: images ?? [
			emoteImage(emoteId, '1.0'),
			emoteImage(emoteId, '2.0'),
			emoteImage(emoteId, '3.0')
		],
		altImage,
		setId: data.emoteSetID,
		source: `https://twitch.tv/${data.emoteType === 'SUBSCRIPTIONS' ? 'subs/' : ''}${userName}`,
		createdAt: null,
		type: data.emoteType ?? null,
		approved: data.emoteState !== 'PENDING',
		public: data.emoteState === 'ACTIVE',
		...(data.emoteAssetType && { animated: data.emoteAssetType === 'ANIMATED' }),
		tier: data.emoteTier,
		cost: data.emoteBitCost,
		global: !!ctx.global,
		deleted: data.emoteState === 'DELETED',
		channels: {
			total: 0,
			list: []
		}
	};
}

export async function getTwitchGlobalEmotes(): Promise<Emotes[]> {
	const { id, emotes } = await getTwitchSet('0');
	return emotes.map((emote) => ({ ...emote, setId: id }));
}

interface GqlSet {
	id: string;
	owner: GqlUser | null;
	emotes: {
		id: string;
		type: string;
		assetType: TwitchEmote['emoteAssetType'];
		subscriptionTier: string | null;
		code: string;
		artist: GqlUser | null;
	}[];
}

type SetData = TwitchSet & { ownerAvatar?: string };

async function setFromTwitch(setId: string): Promise<SetData | null> {
	const source = '[Twitch] Set';
	const set = (await twitchGql<{ emoteSet: GqlSet | null }>(source, EMOTE_SET, { id: setId }))
		.emoteSet;
	if (!set?.emotes?.length) return null;

	const tier = tierNumber(set.emotes.find((emote) => emote.subscriptionTier)?.subscriptionTier);
	return {
		setID: set.id,
		channelID: set.owner?.id ?? null,
		channelLogin: set.owner?.login ?? null,
		channelName: set.owner?.displayName ?? null,
		ownerAvatar: set.owner?.profileImageURL,
		tier: tier ? String(tier) : null,
		emoteList: set.emotes.map(({ id, code, type, assetType, artist }) => ({
			id,
			code,
			type,
			assetType,
			artist
		}))
	};
}

async function setFromIvr(setId: string): Promise<SetData | null> {
	const data = await requestJson<TwitchSet[]>(
		'[IVR] Set',
		`${IVR}/emotes/sets?set_id=${encodeURIComponent(setId)}`
	);
	if (!Array.isArray(data)) throw new ProviderError('[IVR] Set', 502);
	return data[0] ?? null;
}

export async function getTwitchSet(setId: string): Promise<Set> {
	const source = '[Twitch] Set';
	const set = await withIvrFallback(
		`Set ${setId}`,
		() => setFromTwitch(setId),
		() => setFromIvr(setId)
	);

	if (!set) {
		throw new ProviderError(source, 404);
	}

	if (
		!Array.isArray(set.emoteList) ||
		set.emoteList.some((item) => !item?.id || typeof item.code !== 'string')
	)
		throw new ProviderError(source, 502);
	const userName = set.channelID ? compareName(set.channelLogin, set.channelName) : 'Twitch';
	const ownerId = set.channelID ?? TWITCH_ID;
	const subtitle =
		(!set.channelID && 'set.global') ||
		(set.tier && 'set.tier') ||
		(set.emoteList?.[0]?.type === 'FOLLOWER' && 'set.follower') ||
		(set.emoteList?.[0]?.type === 'BITS_BADGE_TIERS' && 'set.bits') ||
		null;

	return {
		id: setId,
		name: null,
		subtitle,
		global: !set.channelID,
		tags: [],
		source: `https://twitch.tv/${set.tier ? 'subs/' : ''}${userName}`,
		provider: 'twitch',
		tier: set.tier ?? null,
		owner: {
			id: ownerId,
			username: userName,
			avatar: (set.channelID && set.ownerAvatar) || (await twitchAvatar({ id: ownerId })),
			source: `https://twitch.tv/${userName}`,
			platform: 'twitch'
		},
		emotes: set.emoteList.map((emote) => ({
			id: emote.id,
			name: emote.code,
			image: emoteImage(emote.id),
			owner: emote.artist ? compareName(emote.artist.login, emote.artist.displayName) : null,
			...(emote.assetType && { animated: emote.assetType === 'ANIMATED' }),
			provider: 'twitch'
		}))
	};
}

export async function getTwitchUser(name: string, isId = false): Promise<User> {
	const source = '[Twitch] User';
	const data = (
		await twitchGql<{ user: TwitchUser | null }>(source, userQuery(isId), { user: name })
	).user;

	if (!data) {
		throw new ProviderError(source, 404);
	}

	const userName = compareName(data.login, data.displayName);

	return {
		id: data.id,
		username: userName,
		avatar: data.profileImageURL,
		source: `https://twitch.tv/${userName}`,
		platform: 'twitch'
	};
}
