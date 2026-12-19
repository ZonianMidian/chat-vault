export const labeledTitle = (label: string, value: string) => `${label} - ${value}`;

type Part = { type: string; value: string };

const joinParts = (parts: Part[], locale: string, capitalized: boolean) =>
	parts
		.map(({ type, value }) =>
			capitalized && type === 'unit'
				? value.charAt(0).toLocaleUpperCase(locale) + value.slice(1)
				: value
		)
		.join('');

const unit = (value: number, unit: 'year' | 'month', locale: string, capitalized: boolean) =>
	joinParts(
		new Intl.NumberFormat(locale, { style: 'unit', unit, unitDisplay: 'long' }).formatToParts(
			value
		),
		locale,
		capitalized
	);

export function durationText(
	years: number,
	months: number,
	locale: string,
	capitalized = false
): string {
	if (typeof Intl.DurationFormat === 'function') {
		const format = new Intl.DurationFormat(locale, { style: 'long' });
		return joinParts(format.formatToParts({ years, months }), locale, capitalized);
	}
	return new Intl.ListFormat(locale, { type: 'unit', style: 'long' }).format([
		...(years ? [unit(years, 'year', locale, capitalized)] : []),
		...(months ? [unit(months, 'month', locale, capitalized)] : [])
	]);
}
