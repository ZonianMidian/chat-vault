import { paintUsers } from '#lib/server/api/channels.ts';
import { endpoint } from '../../../../endpoint';

export const GET = endpoint(
	({ params, url }) => paintUsers(params.provider, params.id, url.searchParams),
	{ maxAge: 60, budget: 'channels' }
);
