import { type ProviderId, resolveProvider } from '#lib/providers/index.ts';
import { createTranslator, type Translator } from '#lib/server/i18n.ts';
import { requireParam } from '#lib/server/params.ts';
import { RequestError } from '#lib/server/http.ts';
import { resolveLocale } from '#lib/i18n/index.ts';

export function provider(value: string | null | undefined): ProviderId {
	const name = resolveProvider(requireParam(value));
	if (name === null) throw new RequestError(400, 'error.provider');
	return name;
}

export function identifier(value: string | null | undefined, pattern: RegExp = /^[\w-]+$/): string {
	const id = requireParam(value);
	if (!pattern.test(id)) throw new RequestError(400, 'error.id');
	return id;
}

export const languagePattern = /^[a-zA-Z]{2,3}(-[a-zA-Z0-9]{2,8})?$/;

export function translator(url: URL): Translator {
	const lang = url.searchParams.get('lang');
	if (lang !== null && !languagePattern.test(lang)) throw new RequestError(400, 'status.400');
	return createTranslator(resolveLocale(lang));
}
