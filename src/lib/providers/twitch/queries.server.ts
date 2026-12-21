/** Aliases keep the field names the mappers and types expect */

const badgeImages = `
	image_url_1x: imageURL(size: NORMAL)
	image_url_2x: imageURL(size: DOUBLE)
	image_url_4x: imageURL(size: QUADRUPLE)`;

export const usersQuery = (
	key: 'ids' | 'logins'
) => `query Users($values: [${key === 'ids' ? 'ID' : 'String'}!]!) {
	users(${key}: $values) {
		id
		login
		displayName
		profileImageURL(width: 150)
	}
}`;

/** `users` skips deleted and suspended accounts, `user` with `lookupType: ALL` still returns them */
export const userLookupQuery = (key: 'ids' | 'logins', count: number) => {
	const [field, type] = key === 'ids' ? ['id', 'ID'] : ['login', 'String'];
	const params = Array.from({ length: count }, (_, i) => `$v${i}: ${type}!`).join(', ');
	const fields = Array.from(
		{ length: count },
		(_, i) =>
			`u${i}: user(${field}: $v${i}, lookupType: ALL) { id login displayName profileImageURL(width: 150) }`
	).join('\n\t');
	return `query UserLookup(${params}) {\n\t${fields}\n}`;
};

export const CHANNEL = `query User($login: String!) {
	user(login: $login, lookupType: ALL) {
		id
		login
		chatColor
		createdAt
		description
		displayName
		bannerImageURL
		primaryColorHex
		offlineImageURL
		profileImageURL(width: 150)
		followers {
			count: totalCount
		}
		roles {
			isStaff
			isPartner
			isAffiliate
		}
		selectedBadge {
			title
			setID
			version${badgeImages}
		}
		lastBroadcast {
			startedAt
			title
			id
			game {
				slug
				boxArt: boxArtURL
				displayName
			}
		}
		stream {
			title
			language
			isMature
			createdAt
			viewersCount
			lastUpdatedAt
			previewImageURL
			game {
				slug
				boxArt: boxArtURL
				displayName
			}
		}
		broadcastBadges {
			title
			setID
			version
			clickURL
			description
			onClickAction${badgeImages}
		}
		cheer {
			badgeTierEmotes(filter: ALL) {
				id
				type
				setID
				assetType
				code: token
				bits: bitsBadgeTierSummary {
					cost: threshold
				}
				artist {
					id
					login
					displayName
				}
			}
		}
		subEmotes: subscriptionProducts {
			tier
			emoteSetID
			displayName
			emotes {
				id
				type
				setID
				assetType
				code: text
			}
		}
		channel {
			socialMedias {
				url
				name
				title
			}
			creatorBadgeFlair {
				assets {
					tier
					image_url_1x: image1xURL
					image_url_2x: image2xURL
					image_url_4x: image4xURL
				}
			}
			localEmoteSets {
				id
				localEmotes: emotes {
					id
					type
					setID
					assetType
					code: text
					artist {
						id
						login
						displayName
					}
				}
			}
			communityPointsSettings {
				name
				image {
					image_url_1x: url
					image_url_2x: url2x
					image_url_4x: url4x
				}
				defaultImage {
					image_url_1x: url
					image_url_2x: url2x
					image_url_4x: url4x
				}
			}
		}
	}
}`;

export const GLOBAL_BADGES = `query GlobalBadges {
	badges {
		id
		title
		setID
		version
		clickURL
		description
		onClickAction${badgeImages}
	}
}`;

export const channelBadges = (
	byId: boolean
) => `query ChannelBadges($user: ${byId ? 'ID!' : 'String!'}) {
	user(${byId ? 'id' : 'login'}: $user, lookupType: ALL) {
		id
		login
		displayName
		profileImageURL(width: 300)
		broadcastBadges {
			id
			title
			setID
			version
			clickURL
			description
			onClickAction${badgeImages}
		}
	}
}`;

export const SEARCH_USERS = `query Channels($userQuery: String!, $limit: Int!) {
	searchUsers(userQuery: $userQuery, first: $limit) {
		edges {
			node {
				id
				login
				displayName
				profileImageURL(width: 150)
				followers {
					count: totalCount
				}
			}
		}
	}
}`;

export const EMOTE = `query Emote($id: ID!) {
	emote(id: $id) {
		id
		setID
		assetType
		state
		suffix
		text
		subscriptionTier
		type
		owner {
			id
			login
			displayName
			profileImageURL(width: 150)
		}
		artist {
			id
			login
			displayName
			profileImageURL(width: 150)
		}
		bitsBadgeTierSummary {
			threshold
		}
	}
}`;

export const EMOTE_SET = `query EmoteSet($id: ID!) {
	emoteSet(id: $id) {
		id
		owner {
			id
			login
			displayName
			profileImageURL(width: 150)
		}
		emotes {
			id
			type
			assetType
			subscriptionTier
			code: token
			artist {
				id
				login
				displayName
			}
		}
	}
}`;
