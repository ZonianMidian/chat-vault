import type { ProviderMeta } from './types';

export type Modules<T> = Record<string, { default?: T }>;

/** `/src/lib/providers/twitch/index.ts` -> `twitch` */
export const folderOf = (path: string): string => path.split('/').at(-2) ?? path;

export function assert(condition: unknown, message: string): asserts condition {
	if (!condition) throw new Error(`[Providers] ${message}`);
}

const ID = /^[a-z0-9][a-z0-9-]*$/;
const KINDS = new Set<ProviderMeta['kind']>(['platform', 'extension']);

const isText = (value: unknown): value is string => typeof value === 'string' && !!value;

function check(path: string, meta: ProviderMeta | undefined): ProviderMeta {
	assert(meta && typeof meta === 'object', `${path} has no default export`);

	const { id, name, website, order, kind } = meta;
	assert(isText(id) && ID.test(id), `${path}: "id" must be lowercase letters, digits or -`);
	assert(id === folderOf(path), `${path}: "id" must match its folder name`);
	assert(isText(name) && isText(website), `${id}: "name" and "website" are required`);
	assert(Number.isFinite(order), `${id}: "order" must be a number`);
	assert(KINDS.has(kind), `${id}: "kind" must be "platform" or "extension"`);
	assert(
		!meta.emoteSearch || Number.isFinite(meta.emoteSearch.order),
		`${id}: "emoteSearch.order" must be a number`
	);
	assert(
		!meta.channel || (meta.channel.hosts.length > 0 && meta.channel.paths.length > 0),
		`${id}: "channel" needs hosts and paths`
	);

	return meta;
}

/** Validates the discovered metadata and sorts it by `order` */
export function loadProviders(modules: Modules<ProviderMeta>): ProviderMeta[] {
	const list = Object.entries(modules).map(([path, module]) => check(path, module.default));

	const seen = new Set<string>();
	for (const { id } of list) {
		assert(!seen.has(id), `"${id}" is defined twice`);
		seen.add(id);
	}

	return list.sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
}

/** Maps every ID and alias, lowercased, to its provider ID */
export function indexAliases(list: readonly ProviderMeta[]): Map<string, string> {
	const index = new Map(list.map(({ id }) => [id, id]));

	for (const { id, aliases = [] } of list) {
		for (const alias of aliases.map((name) => name.toLowerCase())) {
			const taken = index.get(alias);
			assert(!taken || taken === id, `alias "${alias}" of ${id} is taken by ${taken}`);
			index.set(alias, id);
		}
	}

	return index;
}
