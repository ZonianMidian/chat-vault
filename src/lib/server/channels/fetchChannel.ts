import type { ProviderId } from '#lib/providers/index.ts';
import type { ChannelData } from '#lib/types/common.ts';
import type { Translator } from '#lib/server/i18n.ts';

import { withContentUsage, type LateUsage } from '../metadata/usage';
import { resolveProvider } from '#lib/providers/index.ts';
import { RequestError } from '#lib/server/http.ts';
import { getServerProvider } from '../providers';

export interface ChannelRef {
	provider: ProviderId;
	login: string;
}

export async function resolveChannel(platform: string, login: string): Promise<ChannelRef> {
	const canonical = resolveProvider(platform);
	const entry = canonical ? getServerProvider(canonical) : null;
	if (!canonical || !entry?.channel) throw new RequestError(400, 'error.provider');

	return {
		provider: canonical,
		login: entry.resolveChannel ? await entry.resolveChannel(login) : login.toLowerCase()
	};
}

/** With `late`, counts that miss their deadline are streamed to the page */
export async function fetchChannel(
	{ provider, login }: ChannelRef,
	i18n: Translator,
	late?: LateUsage
): Promise<ChannelData> {
	const fetcher = getServerProvider(provider)?.channel;
	if (!fetcher) throw new RequestError(400, 'error.provider');

	return withContentUsage(await fetcher(login, i18n), undefined, late);
}
