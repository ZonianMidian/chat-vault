import type { ServerEntry } from '#lib/server/providers/index.ts';

import { providers } from '#lib/server/providers/index.ts';
import { sortedBy } from '#lib/providers/index.ts';
import source from './openapi.yml?raw';

function series(items: string[], last: string): string {
	return items.length < 2
		? items.join('')
		: `${items.slice(0, -1).join(', ')}${last}${items.at(-1)}`;
}

const names = (list: ServerEntry[], last: 'and' | 'or'): string =>
	series(
		list.map(({ meta }) => meta.name),
		` ${last} `
	);

const having = (test: (entry: ServerEntry) => unknown): ServerEntry[] => providers.filter(test);

const channels = sortedBy(
	having((entry) => entry.channel),
	({ meta }) => meta.channel?.searchOrder
);
const emoteSearch = sortedBy(providers, ({ meta }) => meta.emoteSearch?.order);
const paging = (kind: string) => having(({ meta }) => meta.emoteChannels?.paging === kind);
const pageLimits = having(({ meta }) => meta.emoteChannels?.pageLimit).map(
	({ meta }) => `page ${meta.emoteChannels!.pageLimit} for ${meta.name}`
);

const aliases = having(({ meta }) => meta.aliases?.length).map(
	({ meta }) => `${series(meta.aliases!, ' and ')} for ${meta.name}`
);

/** Fills the provider lists in openapi.yml from the registry */
const tokens: [string, string][] = [
	['__PROVIDER_IDS__', providers.map(({ id }) => (/^\d/.test(id) ? `'${id}'` : id)).join(', ')],
	['__ALIASES__', series(aliases, aliases.length > 2 ? ', and ' : ' and ')],
	['__CHANNEL_PROVIDERS__', names(channels, 'or')],
	['__CHANNEL_SEARCH_PROVIDERS__', names(channels, 'and')],
	[
		'__SET_PROVIDERS__',
		names(
			having((entry) => entry.set),
			'or'
		)
	],
	[
		'__EMOTE_CHANNEL_PROVIDERS__',
		names(
			having((entry) => entry.emoteChannels),
			'or'
		)
	],
	['__PAGED_PROVIDERS__', names(paging('page'), 'and')],
	['__CURSOR_PROVIDERS__', names(paging('cursor'), 'and')],
	['__PAGE_LIMITS__', series(pageLimits, ' and ')],
	['__EMOTE_SEARCH_PROVIDERS__', names(emoteSearch, 'and')],
	[
		'__BADGE_USER_PROVIDERS__',
		names(
			having((entry) => entry.badgeUsers),
			'or'
		)
	],
	[
		'__BADGE_PROVIDERS__',
		names(
			having((entry) => entry.badge),
			'or'
		)
	],
	[
		'__PAINT_PROVIDERS__',
		names(
			having((entry) => entry.paint),
			'or'
		)
	],
	[
		'__PAINT_USER_PROVIDERS__',
		names(
			having((entry) => entry.paintUsers),
			'or'
		)
	],
	[
		'__GLOBAL_PAINT_PROVIDERS__',
		names(
			having((entry) => entry.globalPaints),
			'and'
		)
	],
	[
		'__GLOBAL_BADGE_PROVIDERS__',
		names(
			having((entry) => entry.globalBadges),
			'and'
		)
	]
];

export const openApiDocument = (version: string): string =>
	[...tokens, ['__VERSION__', version]].reduce(
		(document, [token, value]) => document.replaceAll(token, value),
		source
	);
