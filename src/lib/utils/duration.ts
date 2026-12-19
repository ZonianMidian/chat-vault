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

type Unit = 'year' | 'month' | 'hour';

const UNITS: Unit[] = ['year', 'month', 'hour'];
const DURATION = /\b\d{1,3} (?:hour|month|year)s?\b(?:, \d+ months?\b)?/gi;

const unit = (value: number, unit: Unit, locale: string, capitalized: boolean) =>
	joinParts(
		new Intl.NumberFormat(locale, { style: 'unit', unit, unitDisplay: 'long' }).formatToParts(
			value
		),
		locale,
		capitalized
	);

/** `capitalized` lists the units whose translated name starts with a capital, as the source does */
function unitsText(
	amounts: Partial<Record<Unit, number>>,
	locale: string,
	capitalized: ReadonlySet<Unit>
): string {
	if (typeof Intl.DurationFormat === 'function') {
		const parts = new Intl.DurationFormat(locale, { style: 'long' }).formatToParts({
			years: amounts.year,
			months: amounts.month,
			hours: amounts.hour
		});
		return parts
			.map(({ type, unit, value }) =>
				joinParts([{ type, value }], locale, capitalized.has(unit as Unit))
			)
			.join('');
	}
	return new Intl.ListFormat(locale, { type: 'unit', style: 'long' }).format(
		UNITS.filter((name) => amounts[name]).map((name) =>
			unit(amounts[name]!, name, locale, capitalized.has(name))
		)
	);
}

export const durationText = (years: number, months: number, locale: string, capitalized = false) =>
	unitsText({ year: years, month: months }, locale, new Set(capitalized ? UNITS : []));

export function translateDurations(title: string, locale: string): string {
	return title.replace(/\b(Month|Year) (\d{1,2})$/, '$2 $1').replace(DURATION, (text) => {
		const found = [...text.matchAll(/(\d+) (hour|month|year)/gi)];
		const amounts = Object.fromEntries(
			found.map(([, amount, name]) => [name.toLowerCase(), Number(amount)])
		);
		const capitalized = new Set(
			found
				.filter(([, , name]) => name[0] !== name[0].toLowerCase())
				.map(([, , name]) => name.toLowerCase() as Unit)
		);
		return unitsText(amounts, locale, capitalized);
	});
}
