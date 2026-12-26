import type { Extras } from '#lib/types/common.ts';
import type { Translator } from '../i18n';
import type { Fact } from '#lib/facts.ts';

import {
	channelFacts,
	badgeFacts,
	emoteFacts,
	paintFacts,
	motionOf,
	setFacts,
	describe
} from '#lib/facts.ts';
import { channelShowcase, setShowcase, type Shown, isMoving } from '#lib/showcase.ts';
import { fetchExtras as fetchBadgeExtras } from '../badges/fetchExtras';
import { resolveChannel, fetchChannel } from '../channels/fetchChannel';
import { resolvePaint, fetchPaint } from '../paints/fetchPaints';
import { resolveBadge, fetchBadge } from '../badges/fetchBadge';
import { resolveEmote, fetchEmote } from '../emotes/fetchEmote';
import { setTimeout as wait } from 'node:timers/promises';
import { resolveSet, fetchSet } from '../sets/fetchSet';
import { providerName } from '#lib/providers/index.ts';
import { fetchExtras } from '../emotes/fetchExtras';
import { originText } from '#lib/summary.ts';
import { RequestError } from '../http';
import { vividColor } from './color';

export const itemKinds = ['emote', 'badge', 'paint', 'channel', 'set'] as const;
export type ItemKind = (typeof itemKinds)[number];

/** What the previews of a page show, whatever it is about */
export interface Item {
	kind: ItemKind;
	provider: string;
	name: string;
	/** What it is, in the language of the preview */
	label: string;
	/** Warning about the item */
	notice: string | null;
	/** Of its page */
	path: string;
	image: string | null;
	/** Nobody approved the image */
	hidden: boolean;
	/** Any of its images moves */
	animated: boolean;
	facts: Fact[][];
	description: string | null;
	/** Its page on the provider */
	source: string | null;
	color: string | null;
	/** Some emotes of a channel or a set */
	images: string[];
}

/** ms to wait for data of other sources, chats give up early */
const EXTRAS_DEADLINE = 2000;

const extrasOf = (task: Promise<Extras>): Promise<Extras | null> =>
	Promise.race([task.catch(() => null), wait(EXTRAS_DEADLINE, null, { ref: false })]);

const withProtocol = (url: string): string => (url.startsWith('//') ? `https:${url}` : url);

function largest(images: string[]): string {
	const image = images.at(-1);
	if (!image) throw new RequestError(404, 'status.404');
	return withProtocol(image);
}

const showcaseOf = (shown: Shown[]): Pick<Item, 'animated' | 'images'> => ({
	animated: isMoving(shown),
	images: shown.map(({ image }) => withProtocol(image))
});

const pathOf = (kind: ItemKind, provider: string, id: string): string =>
	`/${kind}/${provider}/${id.split('/').map(encodeURIComponent).join('/')}`;

type Loader = (provider: string, id: string, i18n: Translator) => Promise<Item>;

const base = {
	notice: null,
	image: null,
	hidden: false,
	animated: false,
	description: null,
	color: null
};

const loaders: Record<ItemKind, Loader> = {
	async emote(provider, id, i18n) {
		const { t } = i18n;
		const ref = resolveEmote(provider, id);
		const emote = await fetchEmote(ref);
		const extras = await extrasOf(fetchExtras(emote));
		const { name, source } = emote;

		return {
			...base,
			kind: 'emote',
			provider: emote.provider,
			name,
			label: t('seo.emote.kind', {
				provider: providerName(emote.provider),
				global: String(emote.global),
				motion: motionOf(emote)
			}),
			notice:
				emote.approved === false
					? t('seo.emote.unapproved', { provider: providerName(emote.provider) })
					: null,
			path: pathOf('emote', ref.provider, ref.id),
			image: largest(emote.images),
			hidden: emote.approved === false,
			animated: !!emote.animated,
			facts: emoteFacts(emote, extras),
			description: originText(extras?.origin, i18n),
			source,
			images: []
		};
	},

	async badge(provider, id, i18n) {
		const ref = resolveBadge(provider, id);
		const badge = await fetchBadge(ref, i18n);
		const extras = await extrasOf(fetchBadgeExtras(badge));

		return {
			...base,
			kind: 'badge',
			provider: badge.provider,
			name: badge.name,
			label: i18n.t('seo.badge.kind', {
				provider: providerName(badge.provider),
				global: String(badge.global),
				motion: motionOf(badge)
			}),
			path: pathOf('badge', ref.provider, ref.id),
			image: largest(badge.images),
			animated: !!badge.animated,
			facts: badgeFacts(badge, extras),
			description: describe(badge) ?? originText(extras?.origin, i18n),
			source: badge.source,
			images: []
		};
	},

	async paint(provider, id, { t }) {
		const paint = await fetchPaint(resolvePaint(provider, id));

		return {
			...base,
			kind: 'paint',
			provider: paint.provider,
			name: paint.name,
			label: t('seo.paint.kind', {
				provider: providerName(paint.provider),
				global: 'true',
				motion: motionOf(paint)
			}),
			path: pathOf('paint', paint.provider, paint.id),
			animated: !!paint.animated,
			color: vividColor(paint.style.image),
			facts: paintFacts(paint),
			description: describe(paint),
			source: null,
			images: []
		};
	},

	async channel(provider, login, i18n) {
		const ref = await resolveChannel(provider, login);
		const channel = await fetchChannel(ref, i18n, { counts: false });
		const { user } = channel;

		return {
			...base,
			kind: 'channel',
			provider: channel.provider,
			name: user.username,
			label: i18n.t('seo.channel.kind', { provider: providerName(channel.provider) }),
			path: pathOf('channel', ref.provider, ref.login),
			image: user.images.avatar ? withProtocol(user.images.avatar) : null,
			facts: channelFacts(channel),
			description: describe({ name: user.username, description: user.bio }),
			source: channel.source,
			color: user.color,
			...showcaseOf(channelShowcase(channel.content))
		};
	},

	async set(provider, id, { t }) {
		const set = await fetchSet(resolveSet(provider, id));
		const title = set.name ?? t('set.title', { user: set.owner?.username ?? '' });
		const subtitle = set.subtitle && t(set.subtitle, { tier: set.tier ?? '' });

		return {
			...base,
			kind: 'set',
			provider: set.provider,
			name: subtitle && !set.global ? `${title} - ${subtitle}` : title,
			label: t('seo.set.kind', {
				provider: providerName(set.provider),
				global: String(!!set.global)
			}),
			path: pathOf('set', set.provider, set.id),
			image: set.owner?.avatar ? withProtocol(set.owner.avatar) : null,
			facts: setFacts(set),
			source: set.source,
			...showcaseOf(setShowcase(set))
		};
	}
};

export const loadItem = (
	kind: ItemKind,
	provider: string,
	id: string,
	i18n: Translator
): Promise<Item> => loaders[kind](provider, id, i18n);
