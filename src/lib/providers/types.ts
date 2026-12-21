export type ImageKind = 'emote' | 'badge';

/** A link format, e.g. `{ hosts: ['7tv.app'], path: /^\/emotes\/(\w+)/ }` */
export interface EmoteLink {
	/** Matches the host and its subdomains */
	hosts: string[];
	/** The first capture group is the emote ID */
	path: RegExp;
}

export interface ChannelInfo {
	/** Hosts of channel links,subdomains match too */
	hosts: string[];
	/** `url-pattern` paths with a `:username` segment, tried in order */
	paths: string[];
	/** First path segments that are site pages, not channels */
	reserved: string[];
	isLogin(login: string): boolean;
	/** Keep the case of logins taken from links (lowercased by default) */
	caseSensitive?: boolean;
	/** Login format the API accepts. Default `/^[\w-]+$/` */
	apiPattern?: RegExp;
	/** Channel pages use the channel ID instead of the login */
	pathById?: boolean;
	url(login: string): string;
	/** Listed in channel search and live channels, sorted by this value */
	searchOrder?: number;
}

export interface EmoteSearchInfo {
	/** Position in the search filters, the `providers` parameter and mixed results */
	order: number;
	zeroWidth: boolean;
	personal: boolean;
	/** Can sort by owner */
	owner: boolean;
	/** Can sort by upload date */
	date: boolean;
	/** Shortest query it answers */
	minQuery: number;
}

export interface EmoteChannelsInfo {
	/** `page` sends a page number, `cursor` the last item of the previous page as `before` */
	paging: 'page' | 'cursor';
	/** Pages after this one are not offered */
	pageLimit?: number;
}

export interface ImageInfo {
	/** Image sizes in px, smallest first */
	sizes?: Partial<Record<ImageKind, number[]>>;
	/** Hosts that block hotlinking,their images load through wsrv.nl */
	blockedHosts?: RegExp;
	/** Slow CDN hosts,their images load through wsrv.nl first */
	slowHosts?: RegExp;
	/** Kinds the CDN serves without CORS headers,previews read them through wsrv.nl */
	noCors?: ImageKind[];
	/** Previews keep the listed size instead of the file's */
	fixedSize?: ImageKind[];
}

/** Client-safe description of a provider: no network, no secrets */
export interface ProviderMeta {
	/** Lowercase,used in URLs, the API and cache keys */
	id: string;
	name: string;
	website: string;
	/** Position in tabs, mixed lists and the API. Lower comes first */
	order: number;
	/** `platform` hosts channels, `extension` adds emotes to them */
	kind: 'platform' | 'extension';
	/** Other names accepted in URLs and the API */
	aliases?: string[];
	/** Default `/logos/<id>.svg` */
	logo?: string;

	/** Normalizes alternative ID formats of emotes and sets */
	canonicalId?(id: string): string;
	/** ID of the emote a variant derives from,dates and origins are stored for it */
	baseEmoteId?(id: string): string;
	/** Upload date encoded in the emote ID */
	emoteDate?(id: string): string | null;
	/** Largest image of an emote */
	emoteImage?(id: string): string;
	/** Emote ID format the API accepts. Default `/^[\w-]+$/` */
	emoteIdPattern?: RegExp;
	/** Links that open an emote from the search bar */
	emoteLinks?: EmoteLink[];
	/**
	 * How likely a bare ID pasted into the search is one of this provider's emotes. 0 skips it,
	 * candidates are looked up from the highest score down
	 */
	emoteIdScore?(id: string): number;

	/** Required with the server `channel` capability */
	channel?: ChannelInfo;
	/** Required with the server `searchEmotes` capability */
	emoteSearch?: EmoteSearchInfo;
	/** Required with the server `emoteChannels` capability */
	emoteChannels?: EmoteChannelsInfo;
	/** Kinds whose API has no animation flag, it is read from the image instead */
	detectMotion?: (ImageKind | 'paint')[];
	images?: ImageInfo;
}

export const defineProvider = <const T extends ProviderMeta>(meta: T): T => meta;
