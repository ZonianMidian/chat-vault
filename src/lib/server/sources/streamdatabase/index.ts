import type { DateIndex, ExtraInfo } from '#lib/server/providers/types.ts';

import { ProviderError, requestJson } from '#lib/server/http.ts';
import { toIsoDate } from '#lib/utils/index.ts';

const API = 'https://api.streamdatabase.com';

const models = {
	'global-emotes': 'TwitchGlobalEmote',
	'global-badges': 'TwitchGlobalBadge',
	'channel-badges': 'TwitchChannelBadge'
} as const;

export type StreamDatabaseCollection = keyof typeof models;

interface HistoryEntry {
	type: 'added' | 'removed' | 'started_tracking_history' | (string & {});
	timestamp: string | null;
}

interface StreamDatabaseRecord {
	_id: string;
	added?: boolean;
	removed?: boolean;
	history?: HistoryEntry[];
}

interface RecordResponse {
	data?: StreamDatabaseRecord;
}

interface ListRecord extends StreamDatabaseRecord {
	current?: { id?: string; set_id?: string; version?: { id?: string } };
}

interface Context {
	_id: string;
	doc: string;
	docModel: string;
	content?: string;
	pending_content?: string;
	user?: { twitch?: { user?: { display_name?: string; login?: string } } };
	upvote_count?: number;
	downvote_count?: number;
}

interface ContextsResponse {
	data?: Context[];
}

const timestampOf = (entry: HistoryEntry | undefined): null | string => toIsoDate(entry?.timestamp);

function datesOf(record: StreamDatabaseRecord): {
	createdAt: null | string;
	deletedAt: null | string;
} {
	const history = Array.isArray(record.history) ? record.history : [];
	const isRemoved = record.added === false || record.removed === true;

	return {
		createdAt: timestampOf(history.find((entry) => entry?.type === 'added')),
		deletedAt: isRemoved
			? timestampOf(history.findLast((entry) => entry?.type === 'removed'))
			: null
	};
}

const listKeys = {
	'global-emotes': (record: ListRecord) => record.current?.id,
	'global-badges': ({ current }: ListRecord) =>
		current?.set_id && current.version?.id ? `${current.set_id}/${current.version.id}` : null
};

type ListCollection = keyof typeof listKeys;

/** Dates of every Twitch global emote, or badge by `setId/version`, in one request */
export async function fetchStreamDatabaseDates(collection: ListCollection): Promise<DateIndex> {
	const source = '[StreamDatabase] List';
	const { data } = await requestJson<{ data?: ListRecord[] }>(
		source,
		`${API}/twitch/${collection}`
	);
	if (!Array.isArray(data)) throw new ProviderError(source, 502);

	const dates: DateIndex = {};
	for (const record of data) {
		const key = record && listKeys[collection](record);
		const { createdAt } = key ? datesOf(record) : { createdAt: null };
		if (key && createdAt) dates[key] = createdAt;
	}

	return dates;
}

const score = (context: Context) => (context.upvote_count ?? 0) - (context.downvote_count ?? 0);

const isNotFound = (err: unknown): boolean => err instanceof ProviderError && err.status === 404;

async function fetchContext(
	collection: StreamDatabaseCollection,
	recordId: string
): Promise<Context | null> {
	try {
		const { data } = await requestJson<ContextsResponse>(
			'[StreamDatabase] Context',
			`${API}/v1/contexts/${models[collection]}/${recordId}`
		);

		if (!Array.isArray(data)) return null;

		return data.toSorted((a, b) => score(b) - score(a))[0] ?? null;
	} catch (err) {
		if (isNotFound(err)) return null;
		throw err;
	}
}

/** A record StreamDatabase doesn't have is an empty answer, so it is cached like any other */
const unknownRecord: ExtraInfo = { createdAt: null, deletedAt: null, origin: null };

export async function fetchStreamDatabase(
	collection: StreamDatabaseCollection,
	id: string
): Promise<ExtraInfo> {
	const path = `${collection}/${id}`;
	let data: RecordResponse['data'];

	try {
		data = (await requestJson<RecordResponse>('[StreamDatabase]', `${API}/twitch/${path}`))
			.data;
	} catch (err) {
		if (isNotFound(err)) return unknownRecord;
		throw err;
	}

	if (!data) return unknownRecord;

	const dates = datesOf(data);
	const createdAt = dates.createdAt ? new Date(dates.createdAt) : null;
	const deletedAt = dates.deletedAt ? new Date(dates.deletedAt) : null;

	const context = data._id ? await fetchContext(collection, data._id) : null;
	const text = context?.pending_content || context?.content;
	const author = context?.user?.twitch?.user;

	return {
		createdAt,
		deletedAt,
		origin: text
			? {
					source: `https://streamdatabase.com/twitch/${path}`,
					provider: 'StreamDatabase',
					text,
					artist: author ? author.display_name || author.login || null : null
				}
			: null
	};
}
