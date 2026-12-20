import { resolvePaint, fetchPaint } from '#lib/server/paints/fetchPaints.ts';
import { identifier, provider } from '#lib/server/api/params.ts';
import { endpoint } from '../../../endpoint';

export const GET = endpoint(
	async ({ params }) => {
		const ref = resolvePaint(provider(params.provider), identifier(params.id));
		return { ...ref, paint: await fetchPaint(ref) };
	},
	{ maxAge: 300 }
);
