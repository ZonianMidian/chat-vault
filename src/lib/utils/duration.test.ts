import { translateDurations, timeAgo } from './duration';
import { expect, it, vi } from 'vitest';

it.each([
	['JilTV Supporter - 1 Month', 'JilTV Supporter - 1 Mes'],
	['CS2 Event Viewer (10 Hours)', 'CS2 Event Viewer (10 Horas)'],
	['Suscriptor de 7TV - 6 Meses', 'Suscriptor de 7TV - 6 Meses'],
	['New Year 2026', 'New Year 2026'],
	['FFZ Supporter', 'FFZ Supporter']
])('translates only the durations of %s', (title, expected) => {
	expect(translateDurations(title, 'es')).toBe(expected);
});

it('translates durations without Intl.DurationFormat', () => {
	vi.stubGlobal('Intl', Object.create(Intl, { DurationFormat: { value: undefined } }));
	try {
		expect(translateDurations('Supporter - 1 Year, 6 Months', 'es')).toBe(
			'Supporter - 1 Año y 6 Meses'
		);
		expect(translateDurations('Pro (3 months)', 'es')).toBe('Pro (3 meses)');
	} finally {
		vi.unstubAllGlobals();
	}
});

it('says how long ago a date was in the largest whole unit', () => {
	const now = Date.parse('2026-12-21T12:00:00Z');
	const ago = (iso: string, locale: string, capitalized = false) =>
		timeAgo(new Date(iso), locale, capitalized, now);
	expect(ago('2026-12-21T11:59:30Z', 'en')).toBe('1 minute ago');
	expect(ago('2026-12-21T09:00:00Z', 'en')).toBe('3 hours ago');
	expect(ago('2026-12-18T12:00:00Z', 'es')).toBe('hace 3 días');
	expect(ago('2025-11-01T12:00:00Z', 'es')).toBe('hace 1 año');
	expect(ago('2026-12-18T12:00:00Z', 'es', true)).toBe('Hace 3 días');
});
