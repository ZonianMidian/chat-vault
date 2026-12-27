import { createHash } from 'node:crypto';

type Pick = <T extends object>(items: readonly T[], count: number) => T[];

/** `count` different items, in random order */
export const sample: Pick = (items, count) => {
	const pool = [...items];
	const size = Math.min(count, pool.length);

	for (let i = 0; i < size; i++) {
		const pick = i + Math.floor(Math.random() * (pool.length - i));
		[pool[i], pool[pick]] = [pool[pick], pool[i]];
	}

	return pool.slice(0, size);
};

/** Always the same ones for a `seed`, whatever the order of the list */
export const seededSample =
	(seed: string): Pick =>
	(items, count) =>
		items
			.map((item) => {
				const { provider, id, version } = item as Record<string, unknown>;
				const key = JSON.stringify([seed, provider, id, version]);
				return { item, rank: createHash('sha1').update(key).digest('hex') };
			})
			.sort((a, b) => (a.rank < b.rank ? -1 : a.rank > b.rank ? 1 : 0))
			.slice(0, count)
			.map(({ item }) => item);

/** Every provider gets its turn before one repeats, in random order */
export function sampleEach<T extends { provider: string }>(
	items: readonly T[],
	count: number,
	pick: Pick = sample
): T[] {
	const byProvider = Map.groupBy(items, ({ provider }) => provider);
	const providers = [...byProvider.keys()].map((provider) => ({ provider }));
	const groups = pick(providers, providers.length).map(({ provider }) =>
		pick(byProvider.get(provider) ?? [], count)
	);

	const picked: T[] = [];
	for (
		let turn = 0;
		picked.length < count && groups.some((group) => turn < group.length);
		turn++
	) {
		picked.push(...groups.flatMap((group) => group[turn] ?? []));
	}

	return pick(picked.slice(0, count), count);
}
