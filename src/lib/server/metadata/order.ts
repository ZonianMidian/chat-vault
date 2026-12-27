type Entry = { addedAt?: string | null };

/** ms an ID can be older than a lower one and still be part of the sequence */
const SEQUENCE_GAP = 90 * 24 * 60 * 60 * 1000;

const added = ({ addedAt }: Entry): number => (addedAt ? Date.parse(addedAt) : -Infinity);

/** The versions of a badge, like `level~2`, belong to the same ID */
const baseId = (key: string): string => key.split('~')[0];
const version = (key: string): string => key.split('~')[1] ?? '1';

const byVersion = ([a]: [string, unknown], [b]: [string, unknown]): number =>
	version(a).localeCompare(version(b), 'en', { numeric: true });

/** IDs by the date of their oldest version, and each one with its versions in ascending order */
function byDate<T extends Entry>(entries: [string, T][]): [string, T][] {
	return [...Map.groupBy(entries, ([key]) => baseId(key)).values()]
		.map((versions) => {
			const dates = versions.map(([, record]) => added(record)).filter(Number.isFinite);
			return {
				versions: versions.toSorted(byVersion),
				since: dates.length ? Math.min(...dates) : -Infinity
			};
		})
		.sort((a, b) => a.since - b.since || 0)
		.flatMap(({ versions }) => versions);
}

/**
 * Records with the numeric IDs first, in ascending order, and the rest by the date they were added:
 * the undated ones first, ties as they were and the versions of an ID together. A numeric ID out of
 * sequence, much older than the ones below it, goes where its date belongs. These are entries
 * because an object always lists its numeric keys in ascending order
 */
export function inDateOrder<T extends Entry>(records: Record<string, T>): [string, T][] {
	const sequence: [string, T][] = [];
	const strays: [string, T][] = [];
	const others: [string, T][] = [];
	let latest = -Infinity;

	for (const entry of Object.entries(records)) {
		const date = added(entry[1]);

		if (!/^\d+$/.test(entry[0])) others.push(entry);
		else if (entry[1].addedAt && date < latest - SEQUENCE_GAP) strays.push(entry);
		else {
			sequence.push(entry);
			latest = Math.max(latest, date);
		}
	}

	for (const stray of strays) {
		const next = sequence.findIndex(([, record]) => added(record) > added(stray[1]));
		sequence.splice(next, 0, stray);
	}

	return [...sequence, ...byDate(others)];
}
