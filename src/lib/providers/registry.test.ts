import type { ProviderMeta } from './types';

import { loadProviders, indexAliases } from './registry';
import { describe, expect, it } from 'vitest';

const meta = (id: string, extra: Partial<ProviderMeta> = {}): ProviderMeta => ({
	id,
	name: id.toUpperCase(),
	website: `https://${id}.example`,
	order: 0,
	kind: 'extension',
	...extra
});

describe('discovery', () => {
	it('rejects an ID that does not match its folder', () => {
		expect(() => loadProviders({ './a/index.ts': { default: meta('b') } })).toThrow(
			'must match its folder name'
		);
	});

	it('rejects an alias that another provider uses', () => {
		expect(() =>
			indexAliases([meta('a', { aliases: ['x'] }), meta('b', { aliases: ['X'] })])
		).toThrow('alias "x" of b is taken by a');
		expect(() => indexAliases([meta('a'), meta('b', { aliases: ['a'] })])).toThrow(
			'taken by a'
		);
	});
});
