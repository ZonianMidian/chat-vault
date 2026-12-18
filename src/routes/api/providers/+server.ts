import { capabilities, providers } from '#lib/server/providers/index.ts';
import { endpoint } from '../endpoint';

export const GET = endpoint(
	() => ({
		providers: providers.map((provider) => ({
			id: provider.id,
			name: provider.meta.name,
			website: provider.meta.website,
			supports: capabilities(provider)
		}))
	}),
	{ maxAge: 3600 }
);
