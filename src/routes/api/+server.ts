import { endpoint } from './endpoint';

export const GET = endpoint(
	({ url }) => ({
		name: 'Chat Vault',
		version: __VERSION__,
		docs: `${url.origin}/api`,
		openapi: `${url.origin}/api/openapi.yml`
	}),
	{ maxAge: 300 }
);
