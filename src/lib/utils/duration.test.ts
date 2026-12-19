import { translateDurations } from './duration';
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
