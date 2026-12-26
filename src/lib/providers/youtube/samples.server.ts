import { innertube, descend } from './innertube.server';
import { stringAt, field, list } from './json.server';
import { log } from '#lib/server/logger.ts';
import { largest } from './shared.server';

const CHAT_STREAMS = 2;

export type BadgeSample = [label: string, url: string];

interface Sample {
	emojis: unknown[];
	badges: BadgeSample[];
}

interface CommentSample extends Sample {
	/** Emojis that load with the page but are not in the picker, so only their name brings them up */
	hidden: unknown[];
}

export function hiddenEmojis(emojis: unknown[], header: unknown): unknown[] {
	const listed = new Set(
		[...descend(header, 'emojiPickerCategoryRenderer')].flatMap((category) =>
			list(category, 'emojiIds')
		)
	);
	return listed.size ? emojis.filter((emoji) => !listed.has(stringAt(emoji, 'emojiId'))) : [];
}

export async function readComments(videoId: string): Promise<CommentSample | null> {
	const source = '[YouTube] Comments';

	try {
		const watch = await innertube(source, 'next', { videoId });

		const sections = list(watch, 'contents.twoColumnWatchNextResults.results.results.contents');
		const comments = sections.find(
			(section) =>
				field(section, 'itemSectionRenderer.sectionIdentifier') === 'comment-item-section'
		);
		const continuation = stringAt(
			comments,
			'itemSectionRenderer.contents.0.continuationItemRenderer.continuationEndpoint.continuationCommand.token'
		);
		if (!continuation) return null;
		const data = await innertube(source, 'next', { continuation });
		const [header] = descend(data.onResponseReceivedEndpoints, 'commentsHeaderRenderer');
		if (!header) return null;
		const badges = list(data, 'frameworkUpdates.entityBatchUpdate.mutations').flatMap(
			(mutation): BadgeSample[] => {
				const author = field(mutation, 'payload.commentEntityPayload.author');
				const url = stringAt(author, 'sponsorBadgeUrl');
				return url ? [[stringAt(author, 'sponsorBadgeA11y') ?? '', url]] : [];
			}
		);
		const emojis = list(header, 'customEmojis');
		return { emojis, hidden: hiddenEmojis(emojis, header), badges };
	} catch (err) {
		log.debug('YouTube', `Could not read the comments of ${videoId}`, err);
		return null;
	}
}

export interface ChatRef {
	continuation: string;
	isReplay: boolean;
}

export function chatOf(watch: unknown): ChatRef | null {
	const renderer = field(
		watch,
		'contents.twoColumnWatchNextResults.conversationBar.liveChatRenderer'
	);
	const continuation = stringAt(renderer, 'continuations.0.reloadContinuationData.continuation');

	return continuation ? { continuation, isReplay: !!field(renderer, 'isReplay') } : null;
}

async function sampleChat(chat: ChatRef): Promise<Sample> {
	const data = await innertube(
		'[YouTube] Chat',
		chat.isReplay ? 'live_chat/get_live_chat_replay' : 'live_chat/get_live_chat',
		{ continuation: chat.continuation }
	);

	const actions = list(data, 'continuationContents.liveChatContinuation.actions');

	return {
		emojis: [...descend(actions, 'emoji')],
		badges: [...descend(actions, 'liveChatAuthorBadgeRenderer')].flatMap(
			(badge): BadgeSample[] => {
				const url = largest(field(badge, 'customThumbnail.thumbnails'));
				return url ? [[stringAt(badge, 'tooltip') ?? '', url]] : [];
			}
		)
	};
}

export async function sampleChats(live: ChatRef | null, past: string[]): Promise<Sample[]> {
	const replays = past.slice(0, CHAT_STREAMS - (live ? 1 : 0)).map(async (videoId) => {
		const chat = chatOf(await innertube('[YouTube] Chat', 'next', { videoId }));
		return chat ? sampleChat(chat) : null;
	});

	const samples = await Promise.all(
		[...(live ? [sampleChat(live)] : []), ...replays].map((sample) =>
			sample.catch((err): null => {
				log.debug('YouTube', 'Could not read a chat', err);
				return null;
			})
		)
	);

	return samples.filter((sample) => sample !== null);
}
