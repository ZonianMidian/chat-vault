import { paintUsers } from '#lib/server/api/channels.ts';
import { endpoint } from '../../endpoint';

export const GET = endpoint(
	({ url: { searchParams } }) =>
		paintUsers(searchParams.get('provider'), searchParams.get('id'), searchParams),
	{ maxAge: 60, budget: 'channels' }
);
