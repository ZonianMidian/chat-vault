import { resolveChannel, fetchChannel } from '#lib/server/channels/fetchChannel.ts';
import { identifier, translator, provider } from '#lib/server/api/params.ts';
import { fetchChannelEmotes } from '#lib/server/channels/fetchEmotes.ts';
import { getProvider } from '#lib/providers/index.ts';
import { optional } from '#lib/server/load.ts';
import { endpoint } from '../../../endpoint';

export const GET = endpoint(
	async ({ params, url }) => {
		const i18n = translator(url);
		const platform = provider(params.provider);
		const login = identifier(params.login, getProvider(platform)?.channel?.apiPattern);
		const ref = await resolveChannel(platform, login);
		const channel = await fetchChannel(ref, i18n);
		return {
			...ref,
			channel,
			providers: await optional(fetchChannelEmotes(channel.user.id, channel.provider), [])
		};
	},
	{ maxAge: 30, budget: 'channels' }
);
