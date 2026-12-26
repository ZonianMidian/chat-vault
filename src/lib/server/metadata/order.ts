type Entry = { addedAt?: string | null };

/** ms an ID can be older than a lower one and still be part of the sequence */
const SEQUENCE_GAP = 90 * 24 * 60 * 60 * 1000;

const added = ({ addedAt }: Entry): number => (addedAt ? Date.parse(addedAt) : -Infinity);

/**
 * Records with the numeric IDs first, in ascending order, and the rest by the date they were added:
 * the undated ones first and ties as they were. A numeric ID out of sequence, much older than the
 * ones below it, goes where its date belongs. These are entries because an object always lists its
 * numeric keys in ascending order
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

	return [...sequence, ...others.toSorted(([, a], [, b]) => added(a) - added(b) || 0)];
}
