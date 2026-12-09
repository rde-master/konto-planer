// Reconciliation with the bank ("Abgleich"): which bookings the bank's export confirmed, which
// lie in an imported period without being in the export, and what explains a balance that
// differs from the bank's.
import { addDays } from './recurring.js';
import { formatEuro } from './money.js';
import { formatDay } from './dates.js';

/** Days an import covers (both inclusive). */
export type Period = { from: string; to: string };

/**
 * `confirmed`: the booking is a row of the bank's export (green check). `check`: it lies in an
 * imported period but was not in the export – the user has to look at it (red cross).
 * `pending`: the bank has not booked it yet as far as the app knows (question mark) – a
 * provisional booking, or any booking after the last export of an account that gets imports.
 * null: nothing to say (an account without imports, or a booking that does not count).
 */
export type BankState = 'confirmed' | 'check' | 'pending' | null;

/**
 * Period an import covers. The last day of a file is only complete when the file was taken
 * over on a later day: an export made during a day lacks what the bank books until the evening.
 */
export function coveredPeriod(from: string, to: string, importedOn: string): Period | null {
	const end = importedOn > to ? to : addDays(to, -1);
	return end >= from ? { from, to: end } : null;
}

export function inPeriods(date: string, periods: Period[]): boolean {
	return periods.some((p) => p.from <= date && date <= p.to);
}

/** Rows of the export carry its checksum; everything else the app or the user booked. */
export function bankState(
	b: { checksum: string | null; bookingDate: string; source?: string },
	periods: Period[],
	openingDate: string
): BankState {
	if (b.checksum !== null) return 'confirmed';
	if (b.bookingDate < openingDate) return null;
	if (inPeriods(b.bookingDate, periods)) return 'check';
	return b.source === 'provisional' || periods.length > 0 ? 'pending' : null;
}

/** What the mark of a booking that waits for the bank says on its page. */
export function pendingText(source: string): string {
	return source === 'provisional'
		? 'Vorläufig gebucht – die Bank hat die Zahlung noch nicht bestätigt. Der nächste Import ersetzt sie durch die echte Buchung.'
		: 'Noch nicht von der Bank bestätigt. Der nächste Import, der diesen Tag enthält, prüft die Buchung.';
}

export type DifferenceCause =
	/** App and bank agree. */
	| 'match'
	/** The difference is exactly the bookings that were not in the export. */
	| 'unconfirmed'
	/** … exactly the bookings of the opening day: the opening balance already contains them. */
	| 'opening_day'
	/** Something else: the opening balance, or a period that was never imported. */
	| 'unknown';

export type Difference = {
	/** App minus bank on the day of the check (cents). */
	diff: number;
	/** What is left of it without the bookings to check. */
	rest: number;
	cause: DifferenceCause;
};

/**
 * Why the app's balance differs from the bank's on the day of the last export.
 * `unconfirmedSum`: bookings to check up to that day (they count in the app only).
 * `openingDaySum`: confirmed bookings of the opening day (counted on top of the opening
 * balance – wrong if that balance was the one at the end of the day).
 */
export function explainDifference(input: {
	bankBalance: number;
	appBalance: number;
	unconfirmedSum: number;
	openingDaySum: number;
}): Difference {
	const diff = input.appBalance - input.bankBalance;
	const rest = diff - input.unconfirmedSum;
	const cause: DifferenceCause =
		diff === 0
			? 'match'
			: rest === 0
				? 'unconfirmed'
				: input.openingDaySum !== 0 && rest === input.openingDaySum
					? 'opening_day'
					: 'unknown';
	return { diff, rest, cause };
}

/** What a booking that was not in the export is, and what to do about it. */
export function checkAdvice(source: string): string {
	if (source === 'provisional')
		return 'Die Bank hat die Zahlung im importierten Zeitraum nicht gebucht. Kommt sie später, verschiebe sie; kommt sie nicht, nimm sie zurück. Steht sie unter anderem Namen oder Betrag schon in den Buchungen, ordne jene Buchung dem Dauerposten zu – diese hier verschwindet dann.';
	if (source === 'manual')
		return 'Von Hand erfasst, aber nicht im Auszug der Bank gefunden. Stimmen Betrag und Tag nicht mit der Bank überein, korrigiere sie; steht die Zahlung schon als importierte Buchung da, lösche diese hier.';
	if (source === 'adjustment')
		return 'Eine Korrektur des Kontostands im importierten Zeitraum. Stimmt der Stand nach dem Import, lösche sie.';
	if (source === 'settlement')
		return 'Von der App berechnete Kartenabrechnung. Die Bank hat sie so nicht gebucht: Hat sie einen anderen Betrag oder an einem anderen Tag abgebucht, korrigiere die Abrechnung; steht ihre Abbuchung schon als eigene Buchung da, lösche die Abrechnung.';
	if (source === 'interest')
		return 'Von der App berechnete Zinsen. Die Bank hat in diesem Zeitraum keine Gutschrift dafür gebucht – prüfe Zinssatz und Rhythmus.';
	if (source === 'goal')
		return 'Von der App gebuchte Umbuchung für ein Sparziel. Im Auszug der Bank stand sie nicht – buche sie bei der Bank oder nimm sie zurück.';
	return 'Die Buchung stammt aus dem Import des anderen Kontos. Im Auszug dieses Kontos stand sie nicht – prüfe Tag und Betrag.';
}

const signed = (cents: number) => `${cents > 0 ? '+' : ''}${formatEuro(cents)}`;
const bookingsWord = (n: number) => (n === 1 ? 'eine Buchung' : `${n} Buchungen`);

/** What the comparison with the bank says, in the user's words (account page). */
export function differenceText(
	r: Difference & { toCheckCount: number },
	openingDate: string
): string {
	if (r.cause === 'match')
		return r.toCheckCount
			? `Der Stand stimmt mit der Bank überein. ${bookingsWord(r.toCheckCount)[0].toUpperCase()}${bookingsWord(r.toCheckCount).slice(1)} ${r.toCheckCount === 1 ? 'stand' : 'standen'} trotzdem nicht im Auszug – bitte prüfen.`
			: 'Der Stand stimmt mit der Bank überein.';
	if (r.cause === 'unconfirmed')
		return `Die Differenz von ${signed(r.diff)} entspricht genau den Buchungen, die nicht im Auszug der Bank standen. Sind sie geklärt, stimmt der Stand.`;
	const first = r.toCheckCount
		? `Auch ohne die Buchungen, die nicht im Auszug standen, bleiben ${signed(r.rest)} Differenz. `
		: '';
	if (r.cause === 'opening_day')
		return `${first}Das sind genau die Buchungen vom ${formatDay(openingDate)}: Der Startsaldo enthält sie offenbar schon. Setze unter „Bearbeiten“ das Datum „Stand am“ auf den ${formatDay(addDays(openingDate, 1))}.`;
	return `${first}Mögliche Ursachen: Der Startsaldo passt nicht zum Stand der Bank am Morgen des ${formatDay(openingDate)}, oder für einen Zeitraum seit diesem Tag fehlt der Import.`;
}
