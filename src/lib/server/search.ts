import { calculateSimilarity } from '#lib/utils/index.ts';

/** Relevance = provider rank and name similarity */
const POSITION_WEIGHT = 0.6;
const SIMILARITY_WEIGHT = 0.4;

export const collator = new Intl.Collator('en', { sensitivity: 'base', numeric: true });

/**
 * `position` is the provider's rank for the result, ranks past `span` add nothing.
 * Exact names score above 1, so they always lead
 */
export function relevance(term: string, name: string, position: number, span: number): number {
	if (name === term) return 1 + 1 / (position + 1);

	const rank = Math.max(0, 1 - position / span);
	return POSITION_WEIGHT * rank + SIMILARITY_WEIGHT * calculateSimilarity(term, name);
}

/** Round-robin, so no provider fills the first page alone */
export function interleave<T>(lists: T[][]): T[] {
	const longest = Math.max(0, ...lists.map((list) => list.length));

	return Array.from({ length: longest }, (_, i) => lists.flatMap((list) => list[i] ?? [])).flat();
}

/** Next position per provider, as base64url JSON */
export const encodeCursor = (cursor: object): string | null =>
	Object.keys(cursor).length ? Buffer.from(JSON.stringify(cursor)).toString('base64url') : null;

export const readCursor = (value: string): unknown =>
	JSON.parse(Buffer.from(value, 'base64url').toString('utf8'));
