import type { EmoteContext } from '#lib/server/providers/context.ts';
import type { Emotes, Emote, User } from '#lib/types/common.ts';
import type { KickGlobals, KickEmotes } from './types';

import { channelEmotes, uploadDate, emoteImage, getAvatar, kickOwner } from './shared.server';
import { ProviderError, requestJson, exists } from '#lib/server/http.ts';
import { imageAnimated } from '#lib/server/metadata/files.ts';
import { compareName } from '#lib/utils/index.ts';
import { specialType } from './specials.server';

export async function getKickEmote(emoteId: string, ctx: EmoteContext): Promise<Emote> {
	const source = '[Kick] Emote';
	const [id, channel] = emoteId.split('/');

	let emote: Emotes;
	let owner: User | null = null;
	let subOnly = false;

	if (channel) {
		const data = await requestJson<KickEmotes[]>(
			source,
			`https://kick.com/emotes/${encodeURIComponent(channel)}`
		).catch(() => {
			throw new ProviderError(source, 404);
		});

		const userData = channelEmotes(data);
		const emoteData = userData
			.flatMap((group) => group.emotes)
			.find((item) => item.id.toString() === id);

		if (!emoteData) {
			throw new ProviderError(source, 404);
		}

		emote = {
			id: emoteData.id.toString(),
			name: emoteData.name,
			image: emoteImage(emoteData.id),
			type: emoteData.subscribers_only ? 'SUBSCRIPTIONS' : 'FOLLOWER',
			owner: userData[0].slug,
			provider: 'kick'
		};

		subOnly = emoteData.subscribers_only;

		const userName = compareName(userData[0].slug, userData[0].user.username);

		owner = {
			id: userData[0].user_id.toString(),
			avatar: userData[0].user.profile_pic ?? getAvatar(userData[0].user_id),
			source: `https://kick.com/${userName}`,
			username: userName,
			platform: 'kick'
		};
	} else if (ctx.global || ctx.special) {
		emote = (ctx.global ?? ctx.special)!;
		owner = kickOwner;
	} else if (ctx.removed) {
		emote = {
			id,
			name: ctx.removed.emoteName ?? '',
			image: ctx.removed.image ?? emoteImage(id),
			type: 'GLOBALS',
			owner: null,
			provider: 'kick',
			animated: ctx.removed.animated
		};
		owner = kickOwner;
	} else {
		if (!/^\d+$/.test(id) || !(await exists(emoteImage(id)))) {
			throw new ProviderError(source, 404);
		}

		emote = {
			id,
			name: '',
			image: emoteImage(id),
			type: 'CHANNEL',
			owner: null,
			provider: 'kick'
		};
	}

	const special = ctx.special && (ctx.special.type ?? specialType(ctx.special.name));

	return {
		id: emoteId.toLowerCase(),
		name: emote.name,
		provider: 'kick',
		tags: [],
		artist: null,
		owner,
		images: [emote.image, emote.image, emote.image],
		source: owner ? `https://kick.com/${owner.username}${subOnly ? '/subscribe' : ''}` : null,
		createdAt: null,
		approved: true,
		type: ctx.global ? 'GLOBALS' : (special ?? emote.type ?? 'CHANNEL'),
		public: true,
		animated: emote.animated ?? (await imageAnimated(emote.image)),
		global: !!ctx.global,
		deleted: false,
		channels: {
			total: 0,
			list: []
		}
	};
}

export const emoteUploadDate = async (id: string): Promise<string | null> =>
	(await uploadDate(emoteImage(id))) ?? null;

export async function getKickGlobalEmotes(): Promise<Emotes[]> {
	const source = '[Kick] Global Emotes';
	const data = await requestJson<KickGlobals[]>(source, 'https://kick.com/emotes/kick');

	if (!Array.isArray(data)) {
		throw new ProviderError(source, 500);
	}

	return data.flatMap((item) =>
		(item.emotes || []).map((emote) => ({
			id: emote.id.toString(),
			name: emote.name,
			image: emoteImage(emote.id),
			owner: null,
			provider: 'kick'
		}))
	);
}
