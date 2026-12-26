export const sortModes = [
	'default',
	'name-asc',
	'name-desc',
	'uses-desc',
	'uses-asc',
	'channels-desc',
	'channels-asc',
	'date-desc',
	'date-asc'
] as const;
export type SortMode = (typeof sortModes)[number];

export interface SortFields<Item> {
	name: (item: Item) => string;
	uses?: (item: Item) => number | null | undefined;
	channels?: (item: Item) => number | null | undefined;
	date?: (item: Item) => string | Date | null | undefined;
	id?: (item: Item) => string | null | undefined;
}

const withoutSeparators = (title: string): string =>
	title.replace(/(?<=\d)[.,\s](?=\d{3}(?!\d))/g, '');

const count = (value: number | null | undefined): number | undefined =>
	typeof value === 'number' && Number.isFinite(value) ? value : undefined;

function timestamp(value: string | Date | null | undefined): number | undefined {
	if (!value) return undefined;
	const time = value instanceof Date ? value.getTime() : Date.parse(value);
	return Number.isNaN(time) ? undefined : time;
}

export const parseSortMode = (value: string | null | undefined): SortMode =>
	sortModes.find((mode) => mode === value) ?? 'default';

/** Numeric IDs grow over time, the other formats came after them */
const idOrder = (id: string | null | undefined): number =>
	id && /^\d+$/.test(id) ? Number(id) : Infinity;

type Field = 'uses' | 'channels' | 'date';

const fieldOf = (mode: SortMode): Field | null =>
	mode.startsWith('uses')
		? 'uses'
		: mode.startsWith('channels')
			? 'channels'
			: mode.startsWith('date')
				? 'date'
				: null;

function reader<Item>(field: Field, fields: SortFields<Item>): (item: Item) => number | undefined {
	if (field === 'date') return (item) => timestamp(fields.date?.(item));
	return (item) => count(fields[field]?.(item));
}

/** Usage, channel and date orders need at least one item with that data */
export function availableSortModes<Item>(
	items: readonly Item[],
	fields: SortFields<Item>
): SortMode[] {
	const known = new Map<Field, boolean>();
	const has = (field: Field): boolean => {
		if (!known.has(field)) {
			const read = reader(field, fields);
			known.set(field, !!fields[field] && items.some((item) => read(item) !== undefined));
		}
		return known.get(field)!;
	};

	return sortModes.filter((mode) => {
		const field = fieldOf(mode);
		return field === null || has(field);
	});
}

export const effectiveSort = (mode: SortMode, available: readonly SortMode[]): SortMode =>
	available.includes(mode) ? mode : 'default';

/**
 * Unknown counts sort last in both directions, in the order of the provider. Items without a date
 * count as the oldest ones, by ID. Names break ties
 */
export function sortItems<Item>(
	items: readonly Item[],
	mode: SortMode,
	fields: SortFields<Item>,
	locale?: string | null
): Item[] {
	if (mode === 'default') return [...items];

	const { compare } = new Intl.Collator(locale ?? undefined, { numeric: true });
	const names = new Map(items.map((item) => [item, withoutSeparators(fields.name(item))]));
	const byName = (a: Item, b: Item) => compare(names.get(a)!, names.get(b)!);

	if (mode === 'name-asc') return items.toSorted(byName);
	if (mode === 'name-desc') return items.toSorted((a, b) => byName(b, a));

	const read = reader(fieldOf(mode)!, fields);
	const values = new Map(items.map((item) => [item, read(item)]));
	const direction = mode.endsWith('asc') ? 1 : -1;
	const dated = fieldOf(mode) === 'date';
	const ids = new Map(dated ? items.map((item) => [item, idOrder(fields.id?.(item))]) : []);

	return items.toSorted((a, b) => {
		const x = values.get(a);
		const y = values.get(b);
		if (x === undefined && y === undefined) {
			return dated ? direction * (ids.get(a)! - ids.get(b)!) || 0 : 0;
		}
		if (x === undefined || y === undefined) {
			const last = x === undefined ? 1 : -1;
			return dated ? -direction * last : last;
		}
		return direction * (x - y) || byName(a, b);
	});
}
