import type { HandleServerError, ServerInit, Handle } from '@sveltejs/kit/hooks';

import { startGlobalRefresh } from '#lib/server/providers/refresh.ts';
import { readPreferences } from '#lib/tools/preferences.svelte.ts';
import { parseAcceptLanguage } from '#lib/utils/locale.ts';
import { motionAttribute } from '#lib/tools/motion.ts';
import { loadAllLocales } from '#lib/server/i18n.ts';
import { connectRedis } from '#lib/server/redis.ts';
import { resolveLocale } from '#lib/i18n/index.ts';
import { parseTheme } from '#lib/tools/theme.ts';
import { escapeHtml } from '#lib/utils/text.ts';
import { config } from '#lib/server/config.ts';
import { log } from '#lib/server/logger.ts';

const { script, websiteId } = config.analytics;
const analytics =
	script && websiteId
		? `<script defer src="${escapeHtml(script)}" data-website-id="${escapeHtml(websiteId)}"></script>`
		: '';

export const init: ServerInit = async () => {
	await connectRedis();
	startGlobalRefresh();
};

export const handle: Handle = async ({ event, resolve }) => {
	await loadAllLocales();

	const locale = resolveLocale(
		event.cookies.get('locale'),
		...parseAcceptLanguage(event.request.headers.get('accept-language'))
	);
	const theme = parseTheme(event.cookies.get('theme'));
	const { motion } = readPreferences((name) => event.cookies.get(name));

	event.locals.locale = locale;
	event.locals.theme = theme;

	const response = await resolve(event, {
		transformPageChunk: ({ html }) =>
			html
				.replace('%lang%', locale)
				.replace('%theme%', theme ? `data-theme="${theme}"` : '')
				.replace('%motion%', motionAttribute(motion))
				.replace('%analytics%', () => analytics)
	});

	if (response.headers.get('content-type')?.startsWith('text/html')) {
		response.headers.set('Content-Language', locale);
		response.headers.append('Vary', 'Accept-Language, Cookie');
	}

	if (response.status >= 500) {
		log.warn(
			'Server',
			`${event.request.method} ${event.url.pathname} answered ${response.status}`
		);
	}

	return response;
};

export const handleError: HandleServerError = ({ kind, error, event }) => {
	if (kind === 'unknown') {
		log.error('Server', `${event.request.method} ${event.url.pathname} failed`, error);
	}
};
