import type { CategoryInfo, ChannelData, Socials, Badges, Emotes } from '#lib/types/common.ts';
import type { SocialMedia, TwitchUser, GQLEmote, Game } from './types';
import type { Translator } from '#lib/server/i18n.ts';

import {
	getSubscriptionTier,
	generateString,
	getCheerName,
	compareName,
	escapeHtml,
	getFavicon
} from '#lib/utils/index.ts';
import { indexChannelBadges, customBadges, getType } from './badges.server';
import { twitchGql } from '#lib/server/sources/twitch/index.ts';
import { DEFAULT_COLOR } from '#lib/utils/color.ts';
import { ProviderError } from '#lib/server/http.ts';
import { emoteImage } from './shared.server';
import { CHANNEL } from './queries.server';

function defaultBanner(username: string, color: string | null): string {
	const name = escapeHtml(username);

	let text = '';
	while (text.length < 112) {
		text += (text ? ' ' : '') + name;
	}

	const font =
		'fill="#fff" font-size="4rem" font-weight="600" opacity=".1" font-family="Roobert,Helvetica Neue,Helvetica,Arial,sans-serif"';

	const svg =
		`<svg xmlns="http://www.w3.org/2000/svg" height="200">` +
		`<rect width="100%" height="100%" fill="${color ? `#${escapeHtml(color)}` : '#cba6f7'}"/>` +
		`<text x="15" y="27%" ${font}>${text}</text>` +
		`<text x="5" y="60%" ${font}>${text.slice(4)}</text>` +
		`<text y="93%" ${font}>${text.slice(2)}</text>` +
		`</svg>`;

	return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

function mapSocials(list: SocialMedia[] | null | undefined): Socials[] {
	return (list ?? []).flatMap(({ url, name, title }) => {
		try {
			const { url: cleanUrl, icon } = getFavicon(url);
			return [{ name, title, url: cleanUrl, icon }];
		} catch {
			return [];
		}
	});
}

const toCategory = (game: Game | null | undefined): CategoryInfo | null =>
	game
		? {
				url: `https://twitch.tv/directory/category/${game.slug}`,
				name: game.displayName,
				boxArt: game.boxArt.replace('-{width}x{height}', '-285x380')
			}
		: null;

export async function getTwitchChannel(userLogin: string, i18n: Translator): Promise<ChannelData> {
	const source = '[Twitch] Channel';
	const { user: data } = await twitchGql<{ user: TwitchUser | null }>(
		source,
		CHANNEL,
		{ login: userLogin.toLowerCase() },
		i18n.locale
	);

	if (!data) throw new ProviderError(source, 404);
	if (
		!data.id ||
		typeof data.login !== 'string' ||
		!data.login ||
		!data.channel ||
		(data.broadcastBadges != null && !Array.isArray(data.broadcastBadges))
	)
		throw new ProviderError(source, 502);

	const banner = data.bannerImageURL ?? defaultBanner(data.login, data.primaryColorHex);

	const mapEmotes = (list: GQLEmote[] | null | undefined): Emotes[] =>
		(list ?? []).map((e) => ({
			id: e.id,
			name: e.code,
			image: emoteImage(e.id),
			owner: e.artist ? compareName(e.artist.login, e.artist.displayName) : null,
			provider: 'twitch',
			...(e.assetType && { animated: e.assetType === 'ANIMATED' }),
			value: e.bits?.cost ? i18n.number(Number(e.bits.cost)) : undefined
		}));

	const { channel, subEmotes, cheer, broadcastBadges } = data;

	const followerEmotes = channel.localEmoteSets?.[0]?.localEmotes ?? [];
	const bitsEmotes = cheer?.badgeTierEmotes ?? [];

	const subs = Array.from({ length: 3 }, (_, i) => {
		const tier = subEmotes?.[i];

		return {
			title: tier?.displayName ?? '',
			emotes: mapEmotes(tier?.emotes),
			flair: i > 0 ? channel?.creatorBadgeFlair?.assets?.[i - 1]?.image_url_4x : undefined,
			badges: [] as Badges[]
		};
	});

	const userName = compareName(data.login, data.displayName);
	const points = channel.communityPointsSettings;

	const response = {
		provider: 'twitch',
		source: `https://twitch.tv/${userName}`,
		user: {
			id: data.id,
			color: data.chatColor ?? DEFAULT_COLOR,
			backgroundColor: data.primaryColorHex ? `#${data.primaryColorHex}` : '#cba6f7',
			createdAt: data.createdAt,
			bio: data.description?.length ? data.description : null,
			username: userName,
			slug: data.login,
			followers: data.followers.count,
			roles: data.roles,
			socials: mapSocials(channel.socialMedias),
			badge: data.selectedBadge && {
				id: data.selectedBadge.setID,
				title: data.selectedBadge.title,
				version: data.selectedBadge.version,
				image: data.selectedBadge.image_url_2x
			},
			images: {
				avatar: data.profileImageURL,
				banner
			},
			offline: {
				title: data.lastBroadcast?.title ?? null,
				image: data.offlineImageURL ?? banner,
				category: toCategory(data.lastBroadcast?.game),
				streamedAt: data.lastBroadcast?.startedAt ?? null
			},
			stream: data.stream && {
				title: data.stream.title,
				language: data.stream.language,
				isMature: data.stream.isMature,
				createdAt: data.stream.createdAt,
				viewers: data.stream.viewersCount,
				preview: `${data.stream.previewImageURL.replace('-{width}x{height}', '-640x360')}?${generateString(5)}`,
				category: toCategory(data.stream.game)
			}
		},
		content: {
			follower: {
				emotes: mapEmotes(followerEmotes),
				badges: [] as Badges[]
			},
			sub: subs[0],
			subT2: subs[1],
			subT3: subs[2],
			bits: {
				emotes: mapEmotes(bitsEmotes),
				badges: [] as Badges[]
			},
			special: {
				emotes: [] as Emotes[],
				badges: [] as Badges[]
			},
			campaign: {
				emotes: [] as Emotes[],
				badges: [] as Badges[]
			},
			points: {
				animated: false,
				image: points.image?.image_url_4x ?? points.defaultImage.image_url_4x,
				name: points.name ?? i18n.t('channel.points')
			}
		}
	} satisfies ChannelData;

	const { content } = response;

	indexChannelBadges(data.id, broadcastBadges);

	[...(broadcastBadges ?? [])]
		.sort((a, b) => Number(a.version) - Number(b.version))
		.forEach((badge) => {
			const base = {
				id: badge.setID,
				version: `${badge.version}/${data.id}`,
				description: badge.description,
				image: badge.image_url_4x,
				animated: false,
				provider: 'twitch'
			};

			if (badge.setID.startsWith('campaign')) {
				content.campaign.badges.push({
					...base,
					title: badge.title,
					type: getType(badge.setID, false)
				});
			} else if (customBadges.includes(badge.setID)) {
				content.special.badges.push({
					...base,
					title: badge.title,
					type: 'SPECIAL_EVENT'
				});
			} else if (badge.setID === 'bits') {
				content.bits.badges.push({
					...base,
					title: getCheerName(badge.title),
					value: i18n.number(Number(badge.version)),
					type: 'BITS_BADGE_TIERS'
				});
			} else if (badge.setID === 'subscriber') {
				const versionNum = Number(badge.version);
				const tier = getSubscriptionTier(versionNum);

				subs[tier - 1].badges.push({
					...base,
					title: i18n.t('channel.subscriber'),
					value: i18n.duration(versionNum),
					type: 'SUBSCRIPTIONS',
					tier
				});
			}
		});

	return response;
}
