import { emoteChannels } from '#lib/server/api/channels.ts';
import { endpoint } from '../../../../endpoint';

export const GET = endpoint(
	({ params, url }) => emoteChannels(params.provider, params.id, url.searchParams),
	{ maxAge: 60, budget: 'channels' }
);
