import { describe, expect, it } from 'vitest';
import { bookingCard, categoryTip, longDay, transferTip } from './booking-card';

const value = (c: ReturnType<typeof bookingCard>, label: string) =>
	c.lines.find((l) => l.label === label)?.value;

describe('transferTip', () => {
	it('names the account the money goes to or comes from', () => {
		expect(transferTip({ amount: -5000, transfer: { otherAccount: 'Tagesgeld' } })).toBe(
			'Umbuchung auf Tagesgeld'
		);
		expect(transferTip({ amount: 5000, transfer: { otherAccount: 'Girokonto' } })).toBe(
			'Umbuchung von Girokonto'
		);
	});

	it('stays general when the other account is not known', () => {
		expect(transferTip({ amount: -5000, transfer: { otherAccount: null } })).toBe(
			'Umbuchung zwischen deinen Konten'
		);
	});
});

describe('categoryTip', () => {
	const food = { name: 'Supermarkt', parentName: 'Lebensmittel' };
	it('names the category with its main category', () => {
		expect(categoryTip(food, [])).toBe('Kategorie: Lebensmittel › Supermarkt');
	});

	it('names every category of a split booking once', () => {
		const home = { name: 'Haushalt', parentName: null };
		expect(categoryTip(food, [{ category: home }, { category: food }])).toBe(
			'Kategorien: Lebensmittel › Supermarkt, Haushalt'
		);
	});

	it('says when there is none', () => {
		expect(categoryTip(null, [])).toBe('Ohne Kategorie');
	});
});

describe('longDay', () => {
	it('writes the weekday and the date', () => {
		expect(longDay('2026-12-13')).toBe('Sonntag, 13.12.2026');
	});
});

describe('bookingCard', () => {
	it('lists what is known and says what a click does', () => {
		const c = bookingCard(
			{
				bookingDate: '2026-12-11',
				amount: -4000,
				source: 'import',
				counterparty: 'Hausverwaltung',
				purpose: 'Miete Dezember',
				accountName: 'Girokonto',
				category: null,
				transfer: { otherAccount: 'Hauskonto' },
				bank: 'confirmed'
			},
			'Hausverwaltung',
			true
		);
		expect(c.title).toBe('Hausverwaltung');
		expect(c.amount).toBe(-4000);
		expect(value(c, 'Tag')).toBe('Freitag, 11.12.2026');
		expect(value(c, 'Konto')).toBe('Girokonto');
		expect(value(c, 'Umbuchung')).toBe('auf Hauskonto');
		expect(value(c, 'Kategorie')).toBe('Ohne Kategorie');
		// The payee is the title already.
		expect(value(c, 'Empfänger')).toBeUndefined();
		expect(value(c, 'Verwendungszweck')).toBe('Miete Dezember');
		expect(value(c, 'Herkunft')).toBe('Import');
		expect(value(c, 'Abgleich')).toBe('von der Bank gebucht');
		expect(c.hint).toBe('Klicken zum Bearbeiten');
	});

	it('leaves out what a list does not know', () => {
		const c = bookingCard({ bookingDate: '2026-12-11', amount: 1200 }, 'Erstattung', false);
		expect(c.lines.map((l) => l.label)).toEqual(['Tag']);
		expect(c.hint).toBe('Klicken für alle Details');
	});

	it('names a payer of income and takes the hint of the list', () => {
		const c = bookingCard(
			{
				bookingDate: '2026-12-11',
				amount: 1200,
				counterparty: 'Arbeitgeber GmbH',
				counts: false,
				extra: [{ label: 'Bezahlt von', value: 'Erika' }]
			},
			'Gehalt',
			'Klicken zum Einordnen'
		);
		expect(value(c, 'Zahler')).toBe('Arbeitgeber GmbH');
		expect(value(c, 'Kontostand')).toMatch(/zählt nicht/);
		expect(value(c, 'Bezahlt von')).toBe('Erika');
		expect(c.hint).toBe('Klicken zum Einordnen');
		expect(bookingCard({ bookingDate: '2026-12-11', amount: 1 }, 'x', null).hint).toBeNull();
	});
});
