import type { Alternative } from './shared.server';

import { ProviderError } from '#lib/server/http.ts';
import { config } from '#lib/server/config.ts';
import { invidious } from './invidious.server';
import { official } from './data-api.server';
import { log } from '#lib/server/logger.ts';

export function alternatives(): Alternative[] {
	return [
		...(config.youtube.apiKey ? [official] : []),
		...(config.youtube.invidious.trim() ? [invidious] : [])
	];
}

export async function askAlternatives<T>(
	what: string,
	ask: (api: Alternative) => Promise<T | null>
): Promise<T | null> {
	for (const api of alternatives()) {
		try {
			const answer = await ask(api);

			if (answer !== null && !(Array.isArray(answer) && answer.length === 0)) {
				log.info('YouTube', `Got ${what} from ${api.name}`);
				return answer;
			}
		} catch (err) {
			if (!(err instanceof ProviderError && err.status === 404)) {
				log.warn('YouTube', `${api.name} could not provide ${what}`, err);
			}
		}
	}

	return null;
}
