import { MAX_TRANSLATION_LENGTH, translateText } from '#lib/server/translate.ts';
import { limitVisitor, LimitError } from '#lib/server/limit.ts';
import { languagePattern } from '#lib/server/api/params.ts';
import { getRequestEvent, command } from '$app/server';
import { error } from '@sveltejs/kit';

const MAX_TEXTS = 4;

interface TranslateInput {
	texts: string[];
	target: string;
}

function validate(input: unknown): TranslateInput {
	const { texts, target } = (input ?? {}) as Partial<TranslateInput>;
	if (
		typeof target !== 'string' ||
		!languagePattern.test(target) ||
		!Array.isArray(texts) ||
		texts.length > MAX_TEXTS ||
		!texts.every((text) => typeof text === 'string' && text.length <= MAX_TRANSLATION_LENGTH)
	) {
		error(400, 'status.400');
	}
	return { texts, target };
}

export const translateOrigin = command('unchecked', async (input: unknown) => {
	const { texts, target } = validate(input);

	const event = getRequestEvent();
	if (event.request.headers.get('sec-fetch-site') === 'cross-site') error(403, 'status.403');

	try {
		await limitVisitor(event, 'translate');
	} catch (err) {
		if (err instanceof LimitError) error(429, 'status.429');
		throw err;
	}

	return Promise.all(texts.map((text) => translateText(text, target)));
});
