import type { AppConfig } from '#lib/server/config.ts';
import type { RequestEvent } from '@sveltejs/kit';

import { ProviderError, RequestError } from '#lib/server/http.ts';
import { limitVisitor, LimitError } from '#lib/server/limit.ts';
import { publicText } from '#lib/server/response.ts';
import { log } from '#lib/server/logger.ts';
import { isRedirect } from '@sveltejs/kit';

const messages = new Map([
	['error.provider', 'Unsupported provider for this operation'],
	['error.id', 'Invalid identifier'],
	[
		'error.page',
		'Page out of range, or too far past the pages built so far: request the ones before it first'
	],
	['error.endpoint_not_found', 'Unknown endpoint. See /api for documentation.'],
	['status.429', 'Too many requests, try again later'],
	['status.503', 'Provider unavailable']
]);

function describe(event: RequestEvent, err: unknown) {
	if (err instanceof RequestError) {
		return { status: err.status, message: messages.get(err.key) ?? 'Invalid request' };
	}
	if (err instanceof ProviderError) {
		return err.status === 404
			? { status: 404, message: 'Resource not found' }
			: { status: 503, message: 'Provider unavailable' };
	}
	log.error('API', `${event.request.method} ${event.url.pathname} failed`, err);
	return { status: 500, message: 'Internal error' };
}

interface Options {
	maxAge?: number;
	budget?: Exclude<keyof AppConfig['limits'], 'api'>;
}

export function endpoint<T extends RequestEvent>(
	handler: (event: T) => unknown,
	{ maxAge = 0, budget }: Options = {}
) {
	return async (event: T): Promise<Response> => {
		const { request } = event;
		const headers = new Headers({ 'Cache-Control': 'no-store' });
		if (request.method === 'GET' || request.method === 'HEAD')
			headers.set('Access-Control-Allow-Origin', '*');
		try {
			await limitVisitor(event, 'api');
			if (budget) await limitVisitor(event, budget);
			const body = await handler(event);
			if (maxAge)
				return await publicText(request, JSON.stringify(body), 'application/json', maxAge);
			return Response.json(body, { headers });
		} catch (err) {
			if (isRedirect(err)) {
				headers.set('Location', err.location);
				return new Response(null, { status: err.status, headers });
			}
			const error = describe(event, err);
			if (err instanceof LimitError) {
				headers.set('Retry-After', String(err.retryAfter));
				headers.set('RateLimit-Limit', String(err.max));
				headers.set('RateLimit-Remaining', '0');
				headers.set('RateLimit-Reset', String(err.retryAfter));
				headers.set(
					'Access-Control-Expose-Headers',
					'Retry-After, RateLimit-Limit, RateLimit-Remaining, RateLimit-Reset'
				);
			}
			return Response.json({ error }, { status: error.status, headers });
		}
	};
}
