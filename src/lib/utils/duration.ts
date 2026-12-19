/** Full title of a badge listed as a short label plus a value, as in "7TV Subscriber - 6 Months" */
export const labeledTitle = (label: string, value: string) => `${label} - ${value}`;

const unit = (value: number, unit: 'year' | 'month', locale: string) =>
	new Intl.NumberFormat(locale, { style: 'unit', unit, unitDisplay: 'long' }).format(value);

/** "1 año y 9 meses"; `Intl.DurationFormat` is missing on older runtimes */
export function durationText(years: number, months: number, locale: string): string {
	if (typeof Intl.DurationFormat === 'function') {
		return new Intl.DurationFormat(locale, { style: 'long' }).format({ years, months });
	}
	return new Intl.ListFormat(locale, { type: 'unit', style: 'long' }).format([
		...(years ? [unit(years, 'year', locale)] : []),
		...(months ? [unit(months, 'month', locale)] : [])
	]);
}
