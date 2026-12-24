import { publicOrigin } from '#lib/server/origin.ts';
import { endpoint } from './endpoint';

export const GET = endpoint(
	({ url }) => ({
		name: 'Chat Vault',
		version: __VERSION__,
		docs: `${publicOrigin(url)}/api`,
		openapi: `${publicOrigin(url)}/api/openapi.yml`
	}),
	{ maxAge: 300 }
);
