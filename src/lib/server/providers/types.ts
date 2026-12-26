import type {
	ChannelProvider,
	ChannelData,
	Channels,
	Variant,
	Paints,
	Badges,
	Emotes,
	Origin,
	Paint,
	Badge,
	Emote,
	User,
	Set
} from '#lib/types/common.ts';
import type { BadgeContext, EmoteContext, PaintContext } from './context';
import type { EmoteSearchOptions } from '#lib/emotes/search.ts';
import type { PageRequest, SearchPage } from '../emotes/pages';
import type { UsagePage } from '#lib/utils/usage.ts';
import type { Translator } from '../i18n';

/** Upload dates by emote ID, or by `setId/version` for badges */
export type DateIndex = Record<string, string>;

/** Times used, by emote ID, or by `setId/version` for badges */
export type UsageCounts = Record<string, number>;

export type RecordKind = 'emotes' | 'badges' | 'specials';

/** Bundled data of a global or special item, kept after the provider removes it */
export interface GlobalRecord {
	emoteName?: string;
	badgeName?: string | null;
	/** The oldest known date */
	addedAt: string | null;
	/** The latest one, `null` while it is available */
	removedAt: string | null;
	/** Removed on an unknown date */
	removed?: boolean;
	animated?: boolean;
	/** Needed when it can't be worked out from the ID, `null` when the file is gone */
	image?: string | null;
	/** Of a special emote: what it comes from and its set */
	type?: string;
	setId?: string;
	source?: string;
	history?: {
		/** `renamed`, `redrawn`, `removed` or `restored` */
		type: string;
		date: string | null;
		from?: string | null;
		to?: string;
	}[];
}

/** Dates and history of one emote or badge from an outside source */
export interface ExtraInfo {
	createdAt: Date | null;
	deletedAt: Date | null;
	origin: Origin | null;
}

export interface LivePage<C> {
	channels: User[];
	next: C | null;
}

export interface LiveChannels<C = unknown> {
	page(cursor: C | null, count: number): Promise<LivePage<C>>;
	/** Validates a cursor read back from a search URL */
	isCursor(value: unknown): value is C;
	/** Where the next page starts when the first one fails. Omit if it can't be retried */
	retry?: C;
}

/** Server-only capabilities of a provider */
export interface ServerProvider {
	emote(id: string, context: EmoteContext): Promise<Emote>;
	globalEmotes(): Promise<Emotes[]>;
	/** Emotes people unlock instead of having them all: events, drops, rewards, hidden ones... */
	specialEmotes?(): Promise<Emotes[]>;
	set?(id: string): Promise<Set>;
	searchEmotes?(options: EmoteSearchOptions, page: PageRequest): Promise<SearchPage>;
	emoteChannels?(id: string, page: number, before: string | null): Promise<Channels>;
	/** The provider's emotes on a channel, by the channel's platform ID */
	channelEmotes?: Record<string, (channelId: string) => Promise<ChannelProvider>>;
	/** Other versions of an emote, e.g. Twitch modifiers */
	variants?(emote: Emote): Promise<Variant[]>;

	badgeUsers?(id: string, page: number): Promise<Channels>;
	badge?(id: string, context: BadgeContext): Promise<Badge>;
	/** Turns an alternative badge ID into the canonical one. Not cached: it makes no upstream requests */
	resolveBadge?(id: string, globals: Badges[]): Promise<string>;
	globalBadges?(i18n: Translator): Promise<Badges[]>;

	paint?(id: string, context: PaintContext): Promise<Paint>;
	paintUsers?(id: string, page: number): Promise<Channels>;
	globalPaints?(): Promise<Paints[]>;

	channel?(login: string, i18n: Translator): Promise<ChannelData>;
	/** Turns a login, handle or ID into the canonical login. Default: lowercase */
	resolveChannel?(login: string): Promise<string>;
	searchChannels?(query: string): Promise<User[]>;
	/** Channels live now, for channel search without a query */
	liveChannels?: LiveChannels;

	/** Extra dates and history shown on emote and badge pages */
	extras?: {
		supportsEmote?(emote: Emote): boolean;
		supportsBadge?(badge: Badge): boolean;
		emote?(emote: Emote, baseId: string): Promise<ExtraInfo | null>;
		badge?(badge: Badge, badgeId: string): Promise<ExtraInfo | null>;
	};
	dates?: {
		/** Bundled records by ID, badges by `<id>~<version>` past version 1 */
		local?: Partial<Record<RecordKind, Record<string, GlobalRecord>>>;
		/** Kinds whose records list everything, so they are kept up to date with the global list */
		track?: RecordKind[];
		/** Kinds whose list can miss available items: the records complete it and nothing counts as removed */
		partial?: RecordKind[];
		/** When a new global or special emote was uploaded. Default: `globalEmotes`, then when it was first seen */
		emoteAdded?(id: string): Promise<string | null>;
		globalEmotes?(): Promise<DateIndex>;
		globalBadges?(): Promise<DateIndex>;
		/** Set that holds the global emotes, it gets the `globalEmotes` dates */
		globalSet?: string;
	};
	usage?: {
		/** How often each of the provider's emotes was used in a channel's chat */
		channel?(channelId: string, page: number): Promise<UsagePage>;
		globalBadges?(): Promise<UsageCounts>;
		/** Owners of each global paint, by paint ID */
		globalPaints?(): Promise<UsageCounts>;
		/** The usage source reads this platform channel's chat */
		tracksChat?(channelId: string): boolean;
	};
	/** How Supibot origins apply. By default they match by emote ID, then by name */
	origins?: {
		/** Pass them to `emote()` in `context.origins` */
		context?: boolean;
		/** Match by emote ID only */
		exact?: boolean;
		/** Their authors are users of this platform and become the emote's artist */
		artists?: boolean;
	};
	/**
	 * Every capability is cached automatically (see `capabilityPolicies`). Override one's fresh
	 * TTL in seconds, or turn caching off with `false` when it needs no network
	 */
	cache?: Partial<Record<CachedCapability, number | false>>;
}

/** Capabilities the registry caches,nested hooks are named `group.hook` */
export type CachedCapability =
	| 'emote'
	| 'globalEmotes'
	| 'specialEmotes'
	| 'set'
	| 'searchEmotes'
	| 'emoteChannels'
	| 'channelEmotes'
	| 'variants'
	| 'badgeUsers'
	| 'badge'
	| 'globalBadges'
	| 'paint'
	| 'paintUsers'
	| 'globalPaints'
	| 'channel'
	| 'resolveChannel'
	| 'searchChannels'
	| 'liveChannels'
	| 'extras.emote'
	| 'extras.badge'
	| 'dates.globalEmotes'
	| 'dates.globalBadges'
	| 'usage.channel'
	| 'usage.globalBadges'
	| 'usage.globalPaints';

export const defineServerProvider = <const T extends ServerProvider>(provider: T): T => provider;
