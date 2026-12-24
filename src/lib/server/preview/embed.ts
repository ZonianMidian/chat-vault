import type { FactKind, Fact } from '#lib/facts.ts';
import type { Item } from './items';

import { providerName } from '#lib/providers/index.ts';
import { writeFacts, factEmoji } from '#lib/facts.ts';
import { SITE_NAME, absolute } from '#lib/seo.ts';

/**
 * Layout for the links shared on Discord, which replaces the usual preview.
 * https://docs.discord.com/developers/link-previews/component-embeds
 */
const Type = {
	row: 1,
	button: 2,
	section: 9,
	text: 10,
	thumbnail: 11,
	gallery: 12,
	container: 17
} as const;
const LINK_STYLE = 5;

/** Facts that the label and the notice already say */
const LABELED: FactKind[] = ['global', 'animated', 'still', 'unapproved'];

/** Bytes of the whole layout */
const MAX_SIZE = 3000;
const MAX_NAME = 80;
const MAX_DESCRIPTION = 240;
/** Discord rejects the layout if a button has a longer one */
const MAX_BUTTON_URL = 512;

export interface EmbedImages {
	/** Next to the text */
	thumbnail: string | null;
	/** Below it, at full width */
	picture: string | null;
}

const clip = (text: string, limit: number): string => {
	const characters = Array.from(text);
	return characters.length > limit ? `${characters.slice(0, limit - 1).join('')}…` : text;
};

/** Names and biographies can't add formatting, links or mentions */
export const escapeMarkdown = (text: string): string =>
	text.replace(/[\\*_~`|>#[\]()<@:-]/g, '\\$&').replace(/\s+/g, ' ');

const BREAKS_LINK = /[\\*`~|[\]<>]|_.*_|:\/\/|@(?:everyone|here)/;

export function link(name: string, url: string): string {
	const text = name.replace(/\s+/g, ' ');
	if (BREAKS_LINK.test(text)) return escapeMarkdown(text);

	return `[${text}](${url.replace(/[()]/g, (bracket) => (bracket === '(' ? '%28' : '%29'))})`;
}

function writeFact({ kind, text, date, path }: Fact, origin: string): string {
	const emoji = factEmoji[kind];
	// Discord writes the date in the language of each reader
	if (date) return `${emoji} <t:${Math.floor(date.valueOf() / 1000)}:D>`;
	if (!text) return emoji;

	const name = clip(text, MAX_NAME);
	return `${emoji} ${path ? link(name, origin + path) : escapeMarkdown(name)}`;
}

function layout(
	item: Item,
	{ thumbnail, picture }: EmbedImages,
	details: { origin: string; accent: string; description: string | null }
) {
	const { origin, accent, description } = details;
	const page = origin + item.path;
	const name = clip(item.name, MAX_NAME);
	const facts = item.facts.map((row) => row.filter(({ kind }) => !LABELED.includes(kind)));

	const texts = [
		`## ${link(name, page)}\n-# ${escapeMarkdown(item.label)}`,
		item.notice && `${factEmoji.unapproved} ${escapeMarkdown(item.notice)}`,
		writeFacts(facts, { write: (fact) => writeFact(fact, origin) }),
		description && `> ${escapeMarkdown(clip(description, MAX_DESCRIPTION))}`
	]
		.filter((content) => !!content)
		.map((content) => ({ type: Type.text, content }));

	const buttons = [
		{ label: SITE_NAME, url: page },
		{ label: providerName(item.provider), url: item.source ?? '' }
	].filter(({ url }) => /^https?:\/\//.test(url) && url.length <= MAX_BUTTON_URL);

	const image = (url: string) => ({
		media: { url },
		description: name,
		...(item.hidden && { spoiler: true })
	});

	return {
		component: {
			type: Type.container,
			accent_color: parseInt(accent.slice(1), 16),
			components: [
				...(thumbnail
					? [
							{
								type: Type.section,
								components: texts,
								accessory: { type: Type.thumbnail, ...image(thumbnail) }
							}
						]
					: texts),
				...(picture ? [{ type: Type.gallery, items: [image(picture)] }] : []),
				...(buttons.length
					? [
							{
								type: Type.row,
								components: buttons.map((button) => ({
									type: Type.button,
									style: LINK_STYLE,
									...button
								}))
							}
						]
					: [])
			]
		}
	};
}

/** The layout as JSON, without the description if it takes too much */
export function writeEmbed(
	item: Item,
	images: EmbedImages,
	{ origin, accent }: { origin: string; accent: string }
): string {
	const resolved = {
		thumbnail: images.thumbnail && absolute(origin, images.thumbnail),
		picture: images.picture && absolute(origin, images.picture)
	};
	const write = (description: string | null) =>
		JSON.stringify(layout(item, resolved, { origin, accent, description }));

	const full = write(item.description);
	return Buffer.byteLength(full) <= MAX_SIZE ? full : write(null);
}
