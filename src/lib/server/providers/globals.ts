import type { ServerEntry } from './index';

import { providers } from './index';
import { log } from '../logger';

/** Runs `load` on every provider, a provider that fails is logged and left out */
export async function collectGlobals<T>(
	label: string,
	load: (provider: ServerEntry) => Promise<T[]> | undefined
): Promise<T[]> {
	const results = await Promise.allSettled(providers.map(load));
	return results.flatMap((result, i) => {
		if (result.status === 'fulfilled') return result.value ?? [];
		log.error(label, `${providers[i].id} is unavailable`, result.reason);
		return [];
	});
}
