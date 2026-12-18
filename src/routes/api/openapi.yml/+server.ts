import type { RequestHandler } from './$types';

import { openApiDocument } from '#lib/server/openapi.ts';
import { publicText } from '#lib/server/response.ts';

const body = openApiDocument(__VERSION__);

export const GET: RequestHandler = ({ request }) =>
	publicText(request, body, 'application/yaml; charset=utf-8', 300);
