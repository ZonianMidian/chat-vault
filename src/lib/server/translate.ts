import { ProviderError, requestJson } from '#lib/server/http.ts';
import { policies, cached } from '#lib/server/cache.ts';
import { createHash } from 'node:crypto';

export const MAX_TRANSLATION_LENGTH = 5000;

type TranslateResponse = [[string, string][] | null, ...unknown[]];

export function translateText(text: string, target: string): Promise<string> {
	if (!text.trim()) return Promise.resolve(text);

	const language = target.split('-')[0];
	const hash = createHash('sha256').update(text).digest('hex');

	return cached(`translation:${language}:${hash}`, policies.static, async () => {
		const url = new URL('https://translate.googleapis.com/translate_a/single');
		url.search = new URLSearchParams({
			client: 'gtx',
			sl: 'auto',
			tl: language,
			dt: 't',
			q: text
		}).toString();

		const source = '[Translate]';
		const data = await requestJson<TranslateResponse>(source, url);
		const parts = Array.isArray(data) ? data[0] : undefined;

		// Otherwise a malformed answer is cached as an empty translation for days
		if (!Array.isArray(parts) || parts.some((part) => typeof part?.[0] !== 'string'))
			throw new ProviderError(source, 502);

		return parts.map(([translated]) => translated).join('');
	});
}
