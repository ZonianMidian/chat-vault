import { ProviderError, requestJson } from '#lib/server/http.ts';
import { config } from '#lib/server/config.ts';
import { log } from '#lib/server/logger.ts';
import { createHash } from 'node:crypto';
import { ORIGIN } from './shared.server';
import { isRecord } from './json.server';

const INNERTUBE = `${ORIGIN}/youtubei/v1`;

export const CLIENT = { clientName: 'WEB', clientVersion: '2.20250101.00.00', hl: 'en', gl: 'US' };

export interface InnertubeOptions {
	headers?: Record<string, string>;
	hl?: string;
}

export async function innertube(
	source: string,
	endpoint: string,
	body: object,
	{ headers = {}, hl = CLIENT.hl }: InnertubeOptions = {}
): Promise<Record<string, unknown>> {
	const result = await requestJson<unknown>(
		source,
		`${INNERTUBE}/${endpoint}?prettyPrint=false`,
		{
			method: 'POST',
			headers: { 'Content-Type': 'application/json', ...headers },
			body: JSON.stringify({ context: { client: { ...CLIENT, hl } }, ...body })
		}
	);
	if (!isRecord(result) || result.error) throw new ProviderError(source, 502);
	return result;
}

export function sessionHeaders(): Record<string, string> | null {
	const cookie = config.youtube.cookie.trim();
	if (!cookie) return null;

	const secret = cookie.match(/(?:^|;\s*)(?:SAPISID|__Secure-3PAPISID)=([^;]+)/)?.[1];
	if (!secret) {
		log.warn('YouTube', '`youtube.cookie` has no SAPISID: copy the whole Cookie header');
		return null;
	}

	const time = Math.floor(Date.now() / 1000);
	const hash = createHash('sha1').update(`${time} ${secret} ${ORIGIN}`).digest('hex');

	return {
		Cookie: cookie,
		Authorization: `SAPISIDHASH ${time}_${hash}`,
		Origin: ORIGIN,
		'X-Origin': ORIGIN,
		'X-Goog-AuthUser': '0'
	};
}

export function* descend(node: unknown, key: string): Generator<Record<string, unknown>, void> {
	if (!node || typeof node !== 'object') return;

	for (const [name, value] of Object.entries(node)) {
		if (name === key && isRecord(value)) yield value;
		yield* descend(value, key);
	}
}
