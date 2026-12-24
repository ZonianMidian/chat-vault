import type {
	ChannelProvider,
	ChannelContent,
	ChannelData,
	Extras,
	Origin,
	Badge,
	Emote,
	Paint,
	Set
} from '#lib/types/common.ts';

import { withExtras, accessFact, describe, motionOf, ownerOf } from './facts';
import { providerName } from '#lib/providers/index.ts';

/** Descriptions for search engines, in the language of the page */
export interface Writer {
	t: (id: string, options?: { values: Record<string, string | number> }) => string;
	locale: string;
}

const MAX_TAGS = 5;
const MAX_ORIGIN = 200;
const NAMES = 5;

const join = (sentences: (string | null | false | undefined)[]): string =>
	sentences.filter(Boolean).join(' ');

const sentence = (text: string | null | undefined): string | null => {
	const clean = text?.replace(/\s+/g, ' ').trim();
	if (!clean) return null;
	return /[\p{L}\p{N})"'»”]$/u.test(clean) ? `${clean}.` : clean;
};

const listOf = (items: string[], { locale }: Writer): string =>
	new Intl.ListFormat(locale).format(items);

function onDate(
	id: string,
	value: Date | string | null | undefined,
	{ t, locale }: Writer
): string | null {
	const date = value ? new Date(value) : null;
	if (!date || isNaN(date.valueOf())) return null;

	const format = new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'UTC' });
	return t(id, { values: { date: format.format(date) } });
}

const artistsOf = (names: (string | null | undefined)[], writer: Writer): string | null => {
	const known = names.filter((name) => !!name) as string[];
	return known.length
		? writer.t('seo.artist', { values: { artist: listOf(known, writer) } })
		: null;
};

const tagsOf = (tags: string[] | undefined, writer: Writer): string | null =>
	tags?.length
		? writer.t('seo.tags', { values: { tags: tags.slice(0, MAX_TAGS).join(', ') } })
		: null;

const usersOf = (uses: number | null | undefined, { t }: Writer): string | null =>
	uses ? t('seo.users', { values: { count: uses } }) : null;

/** First sentences of its history, which is written in English */
export function originText(
	origins: Origin[] | undefined,
	{ locale }: Pick<Writer, 'locale'>
): string | null {
	const source = origins?.find(({ text }) => text)?.text;
	if (!source || !/^en\b/.test(locale)) return null;

	const text = source
		.replace(/^#+ Links[^]*/m, '')
		.replace(/^#+ .*$/gm, '')
		.replace(/!\[[^\]]*\]\([^)]*\)/g, '')
		.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
		// Left by links that only had an image
		.replace(/\s*\[\s*\]/g, '')
		.replace(/[*_`]{2,}/g, '')
		.replace(/\s+/g, ' ')
		.trim();

	let shown = '';
	for (const { segment } of new Intl.Segmenter('en', { granularity: 'sentence' }).segment(text)) {
		if (shown.length + segment.length > MAX_ORIGIN) break;
		shown += segment;
	}
	return sentence(shown);
}

/** How people get an item */
export function accessText(
	item: { type?: string | null; tier?: number | null; cost?: number | null },
	{ t }: Writer
): string | null {
	const kind = accessFact(item)?.kind;
	if (!kind) return null;

	const text = t('seo.access', {
		values: {
			kind: item.type === 'MEMBERS' ? 'member' : kind,
			tier: item.tier ?? 'none',
			count: item.cost ?? 0
		}
	});
	return text || null;
}

const labelsOf = (item: Emote | Badge | Paint) => ({
	name: item.name,
	provider: providerName(item.provider),
	global: String(item.global),
	motion: motionOf(item)
});

export function emoteSummary(source: Emote, extras: Extras | null, writer: Writer): string {
	const { t } = writer;
	const emote = withExtras(source, extras);
	const owner = ownerOf(emote)?.username;
	const labels = { ...labelsOf(emote), owner: owner ?? '' };
	const { total } = emote.channels;

	return join([
		t(owner ? 'seo.emote.lead_by' : 'seo.emote.lead', { values: labels }),
		emote.zero_width && t('seo.emote.zero_width'),
		// Every channel has the global ones
		!emote.global && total > 0 && t('seo.emote.channels', { values: { count: total } }),
		accessText(emote, writer),
		originText(extras?.origin, writer),
		artistsOf([emote.artist?.username], writer),
		onDate('seo.created', emote.createdAt ?? extras?.createdAt, writer),
		onDate('seo.removed', emote.deletedAt ?? extras?.deletedAt, writer),
		emote.approved === false && t('seo.emote.unapproved', { values: labels }),
		tagsOf(emote.tags, writer)
	]);
}

export function badgeSummary(badge: Badge, extras: Extras | null, writer: Writer): string {
	const { t } = writer;
	const owner = badge.global ? null : ownerOf(badge)?.username;

	return join([
		t('seo.badge.lead', { values: labelsOf(badge) }),
		owner && t('seo.badge.channel', { values: { owner } }),
		sentence(describe(badge)),
		usersOf(badge.uses, writer),
		accessText(badge, writer),
		!describe(badge) && originText(extras?.origin, writer),
		artistsOf(badge.artists?.map(({ username }) => username) ?? [], writer),
		onDate('seo.created', badge.createdAt ?? extras?.createdAt, writer),
		onDate('seo.removed', extras?.deletedAt, writer),
		tagsOf(badge.tags, writer)
	]);
}

export function paintSummary(paint: Paint, writer: Writer): string {
	const { t } = writer;
	const owner = ownerOf(paint)?.username;

	return join([
		t('seo.paint.lead', { values: labelsOf(paint) }),
		sentence(describe(paint)),
		usersOf(paint.uses, writer),
		owner && t('seo.paint.owner', { values: { owner } }),
		artistsOf(paint.artists?.map(({ username }) => username) ?? [], writer),
		onDate('seo.created', paint.createdAt, writer),
		tagsOf(paint.tags, writer)
	]);
}

interface Entry {
	id: string;
	version?: string;
}

const distinct = (items: Entry[]): number =>
	new globalThis.Set(items.map(({ id, version }) => `${id}/${version ?? ''}`)).size;

/** What the channel itself offers */
function contentText(content: ChannelContent, writer: Writer): string | null {
	const { sub, subT2, subT3, follower, bits, special, campaign } = content;
	const groups = [sub, subT2, subT3, follower, bits, special, campaign];
	const parts = (['emotes', 'badges'] as const).flatMap((kind) => {
		const count = distinct(groups.flatMap((group): Entry[] => group?.[kind] ?? []));
		return count ? writer.t(`common.count.${kind}`, { values: { count } }) : [];
	});

	return parts.length
		? writer.t('seo.channel.content', { values: { list: listOf(parts, writer) } })
		: null;
}

/** What it has in each chat extension */
function extensionsText(providers: ChannelProvider[], writer: Writer): string | null {
	const { t } = writer;
	const parts = providers.flatMap(({ provider, sets }) => {
		const count = (sets.find(({ mainSet }) => mainSet) ?? sets[0])?.emotes.length;
		if (!count) return [];

		const emotes = t('common.count.emotes', { values: { count } });
		return t('seo.channel.from', { values: { emotes, provider: providerName(provider) } });
	});

	return parts.length
		? t('seo.channel.extensions', { values: { list: listOf(parts, writer) } })
		: null;
}

export function channelSummary(
	{ provider, user, content }: ChannelData,
	providers: ChannelProvider[],
	writer: Writer
): string {
	const { t } = writer;

	return join([
		t('seo.channel.summary', {
			values: {
				name: user.username,
				provider: providerName(provider),
				followers: t('channel.followers', { values: { count: user.followers } })
			}
		}),
		contentText(content, writer),
		extensionsText(providers, writer),
		onDate('seo.created', user.createdAt, writer),
		user.bio
	]);
}

export function setSummary(set: Set, title: string, writer: Writer): string | null {
	const { t } = writer;
	if (!set.emotes.length) return null;

	const global = !!set.global;
	// The title of the unnamed ones already says it
	const owner = set.name ? ownerOf({ ...set, global })?.username : null;

	return join([
		t('seo.set.summary', {
			values: {
				title,
				count: t('common.count.emotes', { values: { count: set.emotes.length } }),
				provider: providerName(set.provider),
				global: String(global),
				names: listOf(
					set.emotes.slice(0, NAMES).map(({ name }) => name),
					writer
				)
			}
		}),
		owner && t('seo.set.owner', { values: { owner } }),
		tagsOf(set.tags, writer)
	]);
}
