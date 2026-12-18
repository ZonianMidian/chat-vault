import { fetchChannels } from '#lib/server/emotes/fetchChannels.ts';
import { resolveEmote } from '#lib/server/emotes/fetchEmote.ts';
import { RequestError } from '#lib/server/http.ts';
import { identifier, provider } from './params';

export function emoteChannels(
	name: string | null | undefined,
	value: string | null | undefined,
	query: URLSearchParams
) {
	const ref = resolveEmote(provider(name), identifier(value));
	const page = query.get('page') ?? '1';
	if (!/^[1-9]\d{0,5}$/.test(page)) throw new RequestError(400, 'status.400');
	const before = query.get('before');
	return fetchChannels(
		ref.provider,
		ref.id,
		Number(page),
		before === null ? null : identifier(before)
	);
}
