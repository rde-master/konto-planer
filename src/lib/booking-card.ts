// What the desktop shows when the pointer rests on a booking: a card with everything important
// (`bookingCard()`), and short tips for the transfer symbol and the category dots.
import { formatEuro } from './money.js';
import { formatIban } from './iban.js';
import type { BankState } from './reconcile.js';

/** Where a booking comes from (booking page, hover card). */
export const SOURCE_LABELS: Record<string, string> = {
	manual: 'Manuell erfasst',
	import: 'Import',
	adjustment: 'Anpassung',
	provisional: 'Vorläufig aus Dauerposten',
	interest: 'Zinsen (berechnet)',
	goal: 'Umbuchung für Sparziel',
	settlement: 'Kreditkartenabrechnung (berechnet)'
};

const BANK_LABELS: Record<Exclude<BankState, null>, string> = {
	confirmed: 'von der Bank gebucht',
	check: 'nicht im Import – bitte prüfen',
	pending: 'noch nicht von der Bank gebucht'
};

export type CardLine = { label: string; value: string };

/** Content of a hover card: title with amount, lines of facts, the hint what a click does. */
export type HoverContent = {
	title: string;
	/** Signed cents (shown at the right of the title), null = none. */
	amount: number | null;
	lines: CardLine[];
	hint: string | null;
};

type CategoryRef = { name: string; parentName: string | null } | null;

/** Everything a list may know of a booking; missing fields are left out of the card. */
export type CardBooking = {
	bookingDate: string;
	amount: number;
	source?: string | null;
	counterparty?: string | null;
	purpose?: string | null;
	iban?: string | null;
	bookingText?: string | null;
	accountName?: string | null;
	category?: CategoryRef;
	/** Split parts with their categories. */
	parts?: { amount: number; category: CategoryRef }[];
	recurringName?: string | null;
	transfer?: { otherAccount: string | null } | null;
	bank?: BankState;
	/** False for bookings before the account's opening date. */
	counts?: boolean;
	/** Extra lines a list knows of (e.g. who paid in "Ausgleich"). */
	extra?: CardLine[];
};

/** "Sparen › Sparplan", or the name of a main category. */
export function categoryLabel(c: NonNullable<CategoryRef>): string {
	return c.parentName ? `${c.parentName} › ${c.name}` : c.name;
}

/** "Montag, 13.12.2026". */
export function longDay(day: string): string {
	return new Intl.DateTimeFormat('de-DE', {
		weekday: 'long',
		day: '2-digit',
		month: '2-digit',
		year: 'numeric',
		timeZone: 'UTC'
	}).format(new Date(`${day}T12:00:00Z`));
}

/** What the transfer symbol says: "Umbuchung auf Tagesgeld" / "Umbuchung von Girokonto". */
export function transferTip(b: { amount: number; transfer: { otherAccount: string | null } }) {
	const other = b.transfer.otherAccount;
	if (!other) return 'Umbuchung zwischen deinen Konten';
	return `Umbuchung ${b.amount < 0 ? 'auf' : 'von'} ${other}`;
}

/** What the category dots say: the categories of the booking and its parts, each once. */
export function categoryTip(category: CategoryRef, parts: { category: CategoryRef }[] = []) {
	const names = [category, ...parts.map((p) => p.category)]
		.filter((c): c is NonNullable<CategoryRef> => c !== null)
		.map(categoryLabel);
	const unique = [...new Set(names)];
	if (!unique.length) return 'Ohne Kategorie';
	return `${unique.length === 1 ? 'Kategorie' : 'Kategorien'}: ${unique.join(', ')}`;
}

/**
 * The card of a booking. `title` is what the row shows (payee, merchant or alternative name);
 * the payee and the purpose are only repeated when they say something else. `click` is the hint
 * at the bottom: true = the row opens the booking for changes, false = for its details, a text
 * of its own (a row that opens a sheet), or null = the row opens nothing.
 */
export function bookingCard(
	b: CardBooking,
	title: string,
	click: boolean | string | null
): HoverContent {
	const lines: CardLine[] = [{ label: 'Tag', value: longDay(b.bookingDate) }];
	if (b.accountName) lines.push({ label: 'Konto', value: b.accountName });
	if (b.transfer)
		lines.push({
			label: 'Umbuchung',
			value: b.transfer.otherAccount
				? `${b.amount < 0 ? 'auf' : 'von'} ${b.transfer.otherAccount}`
				: 'zwischen deinen Konten'
		});
	if (b.category !== undefined)
		lines.push({
			label: 'Kategorie',
			value: b.category ? categoryLabel(b.category) : 'Ohne Kategorie'
		});
	if (b.parts?.length)
		lines.push({
			label: 'Aufgeteilt',
			value: b.parts
				.map(
					(p) =>
						`${p.category ? categoryLabel(p.category) : 'Ohne Kategorie'} ${formatEuro(Math.abs(p.amount))}`
				)
				.join(', ')
		});
	if (b.counterparty && b.counterparty !== title)
		lines.push({ label: b.amount < 0 ? 'Empfänger' : 'Zahler', value: b.counterparty });
	if (b.iban) lines.push({ label: 'IBAN', value: formatIban(b.iban) });
	if (b.purpose && b.purpose !== title) lines.push({ label: 'Verwendungszweck', value: b.purpose });
	if (b.bookingText) lines.push({ label: 'Buchungstext', value: b.bookingText });
	if (b.recurringName) lines.push({ label: 'Dauerposten', value: b.recurringName });
	if (b.source && SOURCE_LABELS[b.source])
		lines.push({ label: 'Herkunft', value: SOURCE_LABELS[b.source] });
	if (b.bank) lines.push({ label: 'Abgleich', value: BANK_LABELS[b.bank] });
	if (b.counts === false)
		lines.push({ label: 'Kontostand', value: 'zählt nicht (vor dem Startsaldo-Datum)' });
	lines.push(...(b.extra ?? []));
	return {
		title,
		amount: b.amount,
		lines,
		hint:
			click === null
				? null
				: typeof click === 'string'
					? click
					: click
						? 'Klicken zum Bearbeiten'
						: 'Klicken für alle Details'
	};
}
