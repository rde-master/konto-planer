// "Auswertungen": the chosen period stays when switching between the views. Every view keeps
// its own choice in the address, and a chosen year is shared – picked in "Vergleich", it is the
// year of "Kalender", the whole year in "Kategorien" and in "Empfänger".

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const YEAR = /^\d{4}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export type PeriodState = {
	/** The shared year (null: the current one). */
	year: number | null;
	/** "Kategorien": a month ("2026-03") or a year ("2026"). */
	period: string | null;
	/** "Kalender": the open month. */
	month: string | null;
	/** "Empfänger": first and last day. */
	from: string | null;
	to: string | null;
};

function validYear(value: string | null): number | null {
	if (!value || !YEAR.test(value)) return null;
	const year = Number(value);
	return year > 1990 && year < 2200 ? year : null;
}

/** The period parameters of the address (invalid ones left out). */
export function readPeriodState(params: Pick<URLSearchParams, 'get'>): PeriodState {
	const period = params.get('zeitraum');
	const month = params.get('monat');
	const from = params.get('von');
	const to = params.get('bis');
	return {
		year: validYear(params.get('jahr')),
		period: period && (MONTH.test(period) || YEAR.test(period)) ? period : null,
		month: month && MONTH.test(month) ? month : null,
		from: from && DAY.test(from) ? from : null,
		to: to && DAY.test(to) ? to : null
	};
}

/**
 * The period of "Kategorien": the chosen one, else the shared year (a year other than the
 * current one shows as a whole), else this month.
 */
export function categoryPeriod(state: PeriodState, today: string): string {
	if (state.period) return state.period;
	if (state.year && state.year !== Number(today.slice(0, 4))) return String(state.year);
	return today.slice(0, 7);
}

/** The year of "Vergleich" and "Kalender": the shared one, else the year of the categories. */
export function viewYear(state: PeriodState, today: string): number {
	return state.year ?? validYear(state.period?.slice(0, 4) ?? null) ?? Number(today.slice(0, 4));
}

/** "Empfänger" without own days: the shared year as a whole (null: the view's default). */
export function payeeYearRange(state: PeriodState): { from: string; to: string } | null {
	if (state.from || state.to || !state.year) return null;
	return { from: `${state.year}-01-01`, to: `${state.year}-12-31` };
}

/**
 * Parameters to keep when leaving the view: the shared year (`year`, the one the view shows)
 * and the choices of the other views that fit it. The current year needs no parameter.
 */
export function periodPairs(state: PeriodState, today: string): [string, string][] {
	const current = Number(today.slice(0, 4));
	const year = state.year;
	const fits = (value: string | null) => !!value && (!year || value.startsWith(String(year)));
	const pairs: [string, string][] = [];
	if (year && year !== current) pairs.push(['jahr', String(year)]);
	if (state.period && fits(state.period) && state.period !== today.slice(0, 7))
		pairs.push(['zeitraum', state.period]);
	if (state.month && fits(state.month)) pairs.push(['monat', state.month]);
	if (state.from && state.to && fits(state.from)) {
		pairs.push(['von', state.from], ['bis', state.to]);
	}
	return pairs;
}
