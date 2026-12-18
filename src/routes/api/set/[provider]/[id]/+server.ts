import { resolveSet, fetchSet } from '#lib/server/sets/fetchSet.ts';
import { identifier, provider } from '#lib/server/api/params.ts';
import { endpoint } from '../../../endpoint';

export const GET = endpoint(
	async ({ params }) => {
		const ref = resolveSet(provider(params.provider), identifier(params.id));
		return { ...ref, set: await fetchSet(ref) };
	},
	{ maxAge: 300 }
);
