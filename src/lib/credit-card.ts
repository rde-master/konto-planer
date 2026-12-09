// Credit cards ("Kreditkarte"): the balance on the statement day is debited from a giro account
// on the debit day. Settlements already booked are stored; the others are computed here.
import { nextBankDay } from './bank-calendar.js';

const pad = (n: number) => String(n).padStart(2, '0');

function lastDay(year: number, month: number): number {
	return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** The given day of a month; a missing day becomes the last of the month. */
export function dayIn(year: number, month: number, day: number): string {
	let y = year;
	let m = month;
	while (m > 12) {
		m -= 12;
		y++;
	}
	return `${y}-${pad(m)}-${pad(Math.min(day, lastDay(y, m)))}`;
}

function parts(day: string): [number, number, number] {
	const [y, m, d] = day.split('-').map(Number);
	return [y, m, d];
}

/** Statement dates in [from, to]. */
export function statementDates(statementDay: number, from: string, to: string): string[] {
	const out: string[] = [];
	let [y, m] = parts(from);
	for (;;) {
		const s = dayIn(y, m, statementDay);
		if (s > to) break;
		if (s >= from) out.push(s);
		m++;
		if (m > 12) {
			m = 1;
			y++;
		}
	}
	return out;
}

/** Debit day after a statement (same month if the day is later, else the next), as a bank day. */
export function debitDateFor(statementDate: string, debitDay: number): string {
	const [y, m] = parts(statementDate);
	const same = dayIn(y, m, debitDay);
	return nextBankDay(same > statementDate ? same : dayIn(y, m + 1, debitDay));
}

export type CardSetup = {
	statementDay: number;
	debitDay: number;
	openingDate: string;
	openingBalance: number;
};

export type CardEvent = { date: string; amount: number };

export type Settlement = {
	statementDate: string;
	debitDate: string;
	/** Positive cents moved from the giro account to the card (0 = card not in debit). */
	amount: number;
};

/**
 * Settlements not stored yet, from the first statement on or after the opening date up to
 * `until`. `events` are all card movements from the opening date on (bookings, also future
 * ones, and expected payments); stored settlements are already among them.
 */
export function pendingSettlements(
	card: CardSetup,
	events: CardEvent[],
	stored: Set<string>,
	until: string
): Settlement[] {
	const sorted = events
		.filter((e) => e.date >= card.openingDate)
		.sort((a, b) => a.date.localeCompare(b.date));
	const out: Settlement[] = [];
	let i = 0;
	let balance = card.openingBalance;
	const credits: Settlement[] = [];
	for (const s of statementDates(card.statementDay, card.openingDate, until)) {
		while (i < sorted.length && sorted[i].date <= s) balance += sorted[i++].amount;
		// Computed settlements debited by this statement count, too.
		for (const c of credits.splice(0)) {
			if (c.debitDate <= s) balance += c.amount;
			else credits.push(c);
		}
		if (stored.has(s)) continue;
		const settlement = {
			statementDate: s,
			debitDate: debitDateFor(s, card.debitDay),
			amount: balance < 0 ? -balance : 0
		};
		out.push(settlement);
		if (settlement.amount) credits.push(settlement);
	}
	return out;
}

/** Statement and debit day text for the account page ("Abrechnung am 20., Abbuchung am 28."). */
export function settlementText(statementDay: number, debitDay: number): string {
	return `Abrechnung am ${statementDay}., Abbuchung am ${debitDay}.`;
}

/**
 * On a credit card the rows of the statement can be corrected and deleted by hand, too:
 * card exports list pending payments that change later, and amounts in foreign currency.
 */
export function cardCorrectable(accountType: string, source: string): boolean {
	return accountType === 'kreditkarte' && source === 'import';
}

/** Whether a correction changed what counts for the balance (amount or day). */
export function balanceChanged(
	before: { amount: number; bookingDate: string },
	after: { amount: number; bookingDate: string }
): boolean {
	return before.amount !== after.amount || before.bookingDate !== after.bookingDate;
}

export type SettlementInput = { amount: string; debitDate: string };

/**
 * A settlement set by hand: the amount the bank debited (positive cents) and the day.
 * The day must not lie before the statement or in the future.
 */
export function validateSettlement(
	input: { amount: number | null; debitDate: string },
	ctx: { statementDate: string; today: string }
): { values?: { amount: number; debitDate: string }; errors?: Record<string, string> } {
	const errors: Record<string, string> = {};
	if (input.amount === null || !(input.amount > 0))
		errors.amount = 'Bitte einen Betrag größer 0 eingeben, z. B. 412,30.';
	if (!/^\d{4}-\d{2}-\d{2}$/.test(input.debitDate) || Number.isNaN(Date.parse(input.debitDate)))
		errors.debitDate = 'Bitte einen Tag wählen.';
	else if (input.debitDate < ctx.statementDate)
		errors.debitDate = 'Die Abbuchung kann nicht vor dem Abrechnungstag liegen.';
	else if (input.debitDate > ctx.today)
		errors.debitDate = 'Die Abbuchung kann nicht in der Zukunft liegen.';
	if (Object.keys(errors).length) return { errors };
	return { values: { amount: input.amount!, debitDate: input.debitDate } };
}

/** State of a stored settlement in the user's words (account page, booking page). */
export function settlementState(s: {
	amount: number;
	amountSet: boolean;
	/** Bookings of the settlement the app computed (0–2). */
	computedSides: number;
	/** Bookings the bank's import put in their place (0–2). */
	bankSides: number;
}): 'computed' | 'set' | 'deleted' | 'imported' | 'none' {
	if (s.amountSet && s.computedSides > 0) return 'set';
	if (s.bankSides > 0) return 'imported';
	if (s.amountSet) return 'deleted';
	if (s.computedSides > 0) return 'computed';
	return s.amount ? 'imported' : 'none';
}

export const SETTLEMENT_STATE_LABELS: Record<ReturnType<typeof settlementState>, string> = {
	computed: 'berechnet',
	set: 'von Hand korrigiert',
	deleted: 'von Hand gelöscht',
	imported: 'von der Bank gebucht',
	none: 'nichts abzubuchen'
};
