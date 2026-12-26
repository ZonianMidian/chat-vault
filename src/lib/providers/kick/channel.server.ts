import type { CategoryInfo, ChannelData, Socials, Emotes, User } from '#lib/types/common.ts';
import type { PreviousLivestream, KickEmotes, Category, KickUser, UserData } from './types';
import type { Translator } from '#lib/server/i18n.ts';

import { subBadgeImage, channelEmotes, emoteImage, getAvatar } from './shared.server';
import { ProviderError, requestJson } from '#lib/server/http.ts';
import { compareName, getFavicon } from '#lib/utils/index.ts';
import { imageAnimated } from '#lib/server/metadata/files.ts';
import { DEFAULT_COLOR } from '#lib/utils/color.ts';

const defaultOffline = 'https://kick.com/img/default-channel-banners/offline-banner.webp';

const getBanner = (id: number): string =>
	`https://kick.com/img/default-channel-banners/new-default-banner-${(id % 4) + 1}.webp`;

const socialConfig: Record<string, string> = {
	instagram: 'https://instagram.com/',
	twitter: 'https://twitter.com/',
	youtube: 'https://youtube.com/',
	discord: 'https://discord.gg/',
	tiktok: 'https://tiktok.com/@',
	facebook: 'https://facebook.com/'
};

function getSocials(user: UserData): Socials[] {
	return Object.entries(socialConfig).flatMap(([name, baseUrl]) => {
		const handle = user[name as keyof UserData];
		if (typeof handle !== 'string' || handle.trim() === '') return [];

		try {
			const { url, icon } = getFavicon(`${baseUrl}${handle.trim()}`);
			return [{ title: handle.trim(), name, icon, url }];
		} catch {
			return [];
		}
	});
}

const kickDate = (value: string): Date => new Date(value.replace(' ', 'T') + 'Z');

/** Past streams, newest first. Empty when the channel keeps no VODs */
async function pastStreams(login: string): Promise<PreviousLivestream[]> {
	const videos = await requestJson<PreviousLivestream[]>(
		'[Kick] Videos',
		`https://kick.com/api/v2/channels/${login}/videos`
	).catch((): null => null);
	if (!Array.isArray(videos)) return [];
	return videos
		.filter((video) => typeof video?.start_time === 'string')
		.toSorted((a, b) => String(b.start_time).localeCompare(String(a.start_time)));
}

function getCategory(categories: Category[]): CategoryInfo | null {
	const category = categories?.[0];
	if (!category) return null;

	return {
		url: `https://kick.com/category/${category.slug}`,
		name: category.name,
		boxArt: category.banner?.url ?? null
	};
}

export async function getKickChannel(userLogin: string, i18n: Translator): Promise<ChannelData> {
	const source = '[Kick] Channel';
	const login = encodeURIComponent(userLogin);

	const [emotes, { data, badges }, past] = await Promise.all([
		requestJson<KickEmotes[]>(source, `https://kick.com/emotes/${login}`).then((groups) => {
			if (!Array.isArray(groups)) throw new ProviderError(source, 500);
			return Promise.all(
				channelEmotes(groups)
					.flatMap((group) => group.emotes)
					.map(async (emote) => ({
						...emote,
						animated: await imageAnimated(emoteImage(emote.id))
					}))
			);
		}),
		requestJson<KickUser>(source, `https://kick.com/api/v1/channels/${login}`).then(
			async (data) => {
				if (!data?.user) throw new ProviderError(source, 500);
				const badges = await Promise.all(
					(data.subscriber_badges ?? []).map(async (badge) => ({
						...badge,
						animated: await imageAnimated(subBadgeImage(badge.id))
					}))
				);
				return { data, badges };
			}
		),
		pastStreams(login)
	]).catch((err) => {
		if (err instanceof ProviderError && err.status === 500) throw err;
		throw new ProviderError(source, 404);
	});
	const mapEmotes = (subscribersOnly: boolean): Emotes[] =>
		emotes
			.filter((emote) => emote.subscribers_only === subscribersOnly)
			.map((emote) => ({
				id: `${emote.id}/${data.slug}`,
				name: emote.name,
				image: emoteImage(emote.id),
				animated: emote.animated,
				type: subscribersOnly ? 'SUBSCRIPTIONS' : 'FOLLOWER',
				owner: null,
				provider: 'kick'
			}));

	const getOffline = (url: string | undefined): string => {
		const id = url?.match(/([a-f0-9-]{36})-fullsize\.\w+$/i)?.[1];
		return id
			? `https://files.kick.com/images/channel/${data.id}/offline_banner/${id}`
			: defaultOffline;
	};

	const getPreview = (responsive: string | undefined): string =>
		responsive?.split('1280w,')[1]?.split(' ')[1] || defaultOffline;

	const offlineImage = data.offline_banner_image
		? getOffline(data.offline_banner_image.src)
		: defaultOffline;

	const last = past[0];
	const lastEnd = last && kickDate(String(last.start_time));
	if (lastEnd && last.duration > 0) lastEnd.setTime(lastEnd.getTime() + last.duration);

	return {
		provider: 'kick',
		source: `https://kick.com/${data.slug}`,
		user: {
			id: data.user_id.toString(),
			color: DEFAULT_COLOR,
			backgroundColor: '#000',
			createdAt: data.chatroom.created_at,
			bio: data.user.bio?.length ? data.user.bio : null,
			username: data.user.username,
			slug: data.slug,
			followers: data.followersCount,
			roles: {
				isAffiliate: data.is_affiliate && !data.verified,
				isPartner: !!data.verified,
				isStaff: false
			},
			socials: getSocials(data.user),
			badge: null,
			images: {
				avatar: data.user.profile_pic ?? getAvatar(data.id),
				banner: data.banner_image ? data.banner_image.url : getBanner(data.id)
			},
			offline: {
				title: last?.session_title || data.previous_livestreams?.[0]?.session_title || null,
				image: offlineImage,
				category: getCategory(last?.categories ?? data.recent_categories),
				streamedAt: lastEnd && !Number.isNaN(lastEnd.getTime()) ? lastEnd : null
			},
			stream: data.livestream && {
				title: data.livestream.session_title,
				language: data.livestream.lang_iso.toUpperCase(),
				isMature: data.livestream.is_mature,
				createdAt: kickDate(data.livestream.created_at),
				viewers: data.livestream.viewer_count,
				category: getCategory(data.recent_categories),
				preview: getPreview(data.livestream.thumbnail?.responsive)
			}
		},
		content: {
			follower: {
				emotes: mapEmotes(false),
				badges: []
			},
			sub: {
				title: null,
				emotes: mapEmotes(true),
				badges: badges.map((badge) => ({
					animated: badge.animated,
					id: `subscriber/${badge.months}`,
					title: i18n.t('channel.subscriber'),
					value: i18n.duration(badge.months),
					description: null,
					version: data.slug,
					type: 'SUBSCRIPTIONS',
					image: subBadgeImage(badge.id),
					provider: 'kick'
				}))
			},
			subT2: null,
			subT3: null,
			bits: { emotes: [], badges: [] },
			special: { emotes: [], badges: [] },
			campaign: { emotes: [], badges: [] }
		}
	};
}

export async function searchKickChannel(search: string, limit = 50): Promise<User[]> {
	const source = '[Kick] Channels';
	const data = (
		await requestJson<{ channels?: KickUser[] }>(
			source,
			`https://kick.com/api/search?searched_word=${encodeURIComponent(search)}`
		)
	)?.channels;

	if (!data) {
		throw new ProviderError(source, 404);
	}

	return data.slice(0, limit).map((user) => ({
		id: user.user_id.toString(),
		avatar: user.user.profilePic ?? getAvatar(user.user_id),
		source: `https://kick.com/${user.slug}`,
		username: compareName(user.slug, user.user.username),
		platform: 'kick',
		followers: user.followersCount ?? null
	}));
}
