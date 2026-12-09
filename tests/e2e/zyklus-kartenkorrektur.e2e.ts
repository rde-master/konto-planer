import { expect, test, type Page } from '@playwright/test';
import { formatDay, todayBerlin } from '../../src/lib/dates';
import { addDays } from '../../src/lib/recurring';
import { debitDateFor, statementDates } from '../../src/lib/credit-card';
import { openTab } from './reiter';

// Credit card: what the import and the app booked can be corrected and deleted by hand.
test.describe.configure({ mode: 'serial' });

const ADMIN = { username: 'erika', password: 'sehr-geheim-123' };
const GIRO = 'Girokonto Nachbesserung';
const CARD = 'Nachbesserkarte';
// Invented, with valid check digits.
const GIRO_IBAN = 'DE93123456780009990021';
const today = todayBerlin();
const opening = addDays(today, -34);
// Statement about ten days ago, debit about five days ago: one settlement is already due.
const statementDay = Number(addDays(today, -10).slice(8));
const debitDay = Number(addDays(today, -5).slice(8));
const last = statementDates(statementDay, opening, today).at(-1)!;
const next = statementDates(statementDay, addDays(today, 1), addDays(today, 40))[0];
const lastDebit = debitDateFor(last, debitDay);

const day = (d: string) => d.split('-').reverse().join('.');
const HEADER =
	'Bezeichnung Auftragskonto;IBAN Auftragskonto;BIC Auftragskonto;Bankname Auftragskonto;Buchungstag;Valutadatum;Name Zahlungsbeteiligter;IBAN Zahlungsbeteiligter;BIC (SWIFT-Code) Zahlungsbeteiligter;Buchungstext;Verwendungszweck;Betrag;Waehrung;Saldo nach Buchung;Bemerkung;Kategorie;Gekennzeichneter Umsatz;Glaeubiger ID;Mandatsreferenz';
// Longer than a note typed by hand may be: saving the booking must not stumble over it.
const LONG = `Vorgemerkt 0815 ${'Kartenumsatz Ausland '.repeat(8)}`.trim();
const ROWS = [
	`Kreditkarte Muster;;;Musterbank eG;${day(addDays(today, -1))};${day(addDays(today, -1))};Backstube Nachbesserung;;;Kartenzahlung;Brot;-12,50;EUR;;;;;;`,
	`Kreditkarte Muster;;;Musterbank eG;${day(addDays(today, -2))};${day(addDays(today, -2))};Versandhaus Nachbesserung;;;Kartenzahlung;${LONG};-30,00;EUR;;;;;;`
];
const FILE = {
	name: 'karte-nachbesserung.csv',
	mimeType: 'text/csv',
	buffer: Buffer.from([HEADER, ...ROWS].join('\r\n') + '\r\n', 'latin1')
};

async function login(page: Page) {
	await page.context().clearCookies();
	await page.goto('/login');
	await page.getByLabel('Benutzername').fill(ADMIN.username);
	await page.getByLabel('Passwort', { exact: true }).fill(ADMIN.password);
	await page.getByRole('button', { name: 'Anmelden' }).click();
	await expect(page).toHaveURL('/');
}

async function openAccount(page: Page, name: string) {
	await page.goto('/konten');
	await page.getByRole('link', { name: new RegExp(name) }).click();
	await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
}

async function openBooking(page: Page, payee: string) {
	await page.goto(`/buchungen?q=${encodeURIComponent(payee)}`);
	await page
		.getByRole('main')
		.getByRole('link', { name: new RegExp(`^${payee}`) })
		.click();
	await expect(page.getByRole('heading', { level: 1, name: payee })).toBeVisible();
}

async function preview(page: Page) {
	await openAccount(page, CARD);
	await page.getByRole('link', { name: 'CSV importieren' }).click();
	await page.getByLabel('CSV-Datei').setInputFiles(FILE);
	await page.getByRole('button', { name: 'Vorschau zeigen' }).click();
}

const balance = (page: Page) => page.getByLabel('Kontostand', { exact: true });
const past = (page: Page) =>
	page
		.getByRole('region', { name: 'Bisher abgebucht' })
		.getByRole('listitem', { name: `Abbuchung für ${formatDay(last)}` });

test('a computed statement is corrected, computed again, deleted and brought back', async ({
	page
}) => {
	await login(page);
	await page.goto('/konten');
	await page.getByRole('button', { name: 'Konto anlegen' }).click();
	let sheet = page.getByRole('dialog', { name: 'Neues Konto' });
	await sheet.getByLabel('Name').fill(GIRO);
	await sheet.getByLabel('IBAN (optional)').fill(GIRO_IBAN);
	await sheet.getByLabel('Betrag in €').fill('1.000');
	await sheet.getByLabel('Stand am').fill(opening);
	await sheet.getByRole('button', { name: 'Anlegen' }).click();
	await expect(sheet).toBeHidden();

	await page.getByRole('button', { name: 'Konto anlegen' }).click();
	sheet = page.getByRole('dialog', { name: 'Neues Konto' });
	await sheet.getByText('Kreditkarte', { exact: true }).click();
	await sheet.getByLabel('Name').fill(CARD);
	await sheet.getByLabel('Betrag in €').fill('0');
	await sheet.getByLabel('Stand am').fill(opening);
	await sheet.getByLabel('Abbuchung von').selectOption({ label: GIRO });
	await sheet.getByLabel('Abrechnungstag (1–31)').fill(String(statementDay));
	await sheet.getByLabel('Abbuchungstag (1–31)').fill(String(debitDay));
	await sheet.getByRole('button', { name: 'Anlegen' }).click();
	await expect(sheet).toBeHidden();

	// A purchase before the last statement: the app debits 80 € from the giro account.
	await page.goto('/buchungen');
	await page.getByRole('button', { name: 'Buchung erfassen' }).click();
	const entry = page.getByRole('dialog', { name: 'Neue Buchung' });
	await entry.getByLabel('Betrag in €').fill('80');
	await entry.getByLabel('Konto').selectOption({ label: CARD });
	await entry.getByLabel('Datum').fill(addDays(last, -4));
	await entry.getByLabel('Empfänger/Zahler (optional)').fill('Möbelhaus Nachbesserung');
	await entry.getByRole('button', { name: 'Buchen' }).click();
	await expect(entry).toBeHidden();
	await openAccount(page, GIRO);
	await expect(balance(page)).toHaveText(/920,00\s€/);

	// The bank debited 75 €: both bookings follow, the rest goes into the next statement.
	await openAccount(page, CARD);
	await expect(past(page)).toHaveAttribute('data-settlement', 'computed');
	await past(page).getByRole('link').click();
	await page.getByRole('button', { name: 'Abrechnung korrigieren' }).click();
	const correct = page.getByRole('dialog', { name: 'Abrechnung korrigieren' });
	await correct.getByLabel('Abgebucht in €').fill('0');
	await correct.getByRole('button', { name: 'Sichern' }).click();
	await expect(correct.getByText('Bitte einen Betrag größer 0 eingeben')).toBeVisible();
	await correct.getByLabel('Abgebucht in €').fill('75');
	await correct.getByRole('button', { name: 'Sichern' }).click();
	await expect(correct).toBeHidden();
	await expect(page.getByRole('status')).toContainText('Abrechnung geändert');
	await expect(page.getByRole('main')).toContainText('von Hand korrigiert');
	await openAccount(page, GIRO);
	await expect(balance(page)).toHaveText(/925,00\s€/);
	await openAccount(page, CARD);
	await expect(balance(page)).toHaveText(/−5,00\s€/);
	await expect(past(page)).toHaveAttribute('data-settlement', 'set');
	await expect(
		page
			.getByRole('region', { name: 'Abrechnung' })
			.getByRole('listitem', { name: `Abrechnung ${formatDay(next)}` })
	).toContainText(/5,00\s€/);

	// Back to what the app computes.
	await past(page).getByRole('button', { name: 'Wieder berechnen' }).click();
	await expect(page.getByRole('status')).toContainText('wird wieder berechnet');
	await expect(past(page)).toHaveAttribute('data-settlement', 'computed');
	await expect(balance(page)).toHaveText(/0,00\s€/);

	// Deleted: gone on both accounts and not booked again.
	await past(page).getByRole('link').click();
	await page.getByRole('button', { name: 'Abrechnung löschen' }).click();
	await page
		.getByRole('dialog', { name: 'Abrechnung löschen' })
		.getByRole('button', { name: 'Löschen' })
		.click();
	await expect(page.getByRole('heading', { level: 1, name: CARD })).toBeVisible();
	await expect(balance(page)).toHaveText(/−80,00\s€/);
	await expect(past(page)).toHaveAttribute('data-settlement', 'deleted');
	await openAccount(page, GIRO);
	await expect(balance(page)).toHaveText(/1\.000,00\s€/);

	await openAccount(page, CARD);
	await past(page).getByRole('button', { name: 'Wieder berechnen' }).click();
	await expect(past(page)).toHaveAttribute('data-settlement', 'computed');
	await openAccount(page, GIRO);
	await expect(balance(page)).toHaveText(/920,00\s€/);
});

test('the debit of the bank takes the place of the computed one; undoing brings it back', async ({
	page
}) => {
	await login(page);
	const row = `Girokonto Muster;${GIRO_IBAN};GENODEF1XXX;Musterbank eG;${day(lastDebit)};${day(lastDebit)};Kartenservice Musterbank;;;Lastschrift;Abrechnung Kreditkarte;-80,00;EUR;;;;;;`;
	await openAccount(page, GIRO);
	await page.getByRole('link', { name: 'CSV importieren' }).click();
	await page.getByLabel('CSV-Datei').setInputFiles({
		name: 'giro-nachbesserung.csv',
		mimeType: 'text/csv',
		buffer: Buffer.from([HEADER, row].join('\r\n') + '\r\n', 'latin1')
	});
	await page.getByRole('button', { name: 'Vorschau zeigen' }).click();
	await page.getByRole('button', { name: 'Übernehmen' }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Import übernommen' })).toBeVisible();

	// One debit only; the card's side is still the app's and can be corrected.
	await openAccount(page, GIRO);
	await expect(balance(page)).toHaveText(/920,00\s€/);
	await openAccount(page, CARD);
	await expect(past(page)).toHaveAttribute('data-settlement', 'imported');
	await expect(past(page).getByRole('button', { name: 'Wieder berechnen' })).toHaveCount(0);
	await past(page).getByRole('link').click();
	await expect(page.getByRole('button', { name: 'Abrechnung korrigieren' })).toBeVisible();

	await openAccount(page, GIRO);
	await page.getByRole('link', { name: 'CSV importieren' }).click();
	await page.getByRole('button', { name: 'Letzten Import rückgängig machen' }).click();
	await page
		.getByRole('dialog', { name: 'Import rückgängig' })
		.getByRole('button', { name: 'Rückgängig machen' })
		.click();
	await expect(page.getByRole('main')).toContainText('rückgängig gemacht');
	await openAccount(page, CARD);
	await expect(past(page)).toHaveAttribute('data-settlement', 'computed');
	await openAccount(page, GIRO);
	await expect(balance(page)).toHaveText(/920,00\s€/);
});

test('an imported card booking is corrected and deleted; the next import leaves it alone', async ({
	page
}) => {
	await login(page);
	await preview(page);
	await page.getByRole('button', { name: 'Übernehmen' }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Import übernommen' })).toBeVisible();
	await openAccount(page, CARD);
	await expect(balance(page)).toHaveText(/−42,50\s€/);

	// The pending payment was settled with another amount.
	await openBooking(page, 'Versandhaus Nachbesserung');
	// The sheets of the page stay in the DOM: the form of the booking itself.
	const main = page.locator('form[action="?/update"]');
	await main.getByLabel('Betrag in €').fill('35');
	await main.getByRole('button', { name: 'Sichern' }).click();
	await expect(page.getByRole('status')).toContainText('Änderungen gesichert');
	await expect(page.getByRole('note', { name: 'Abgleich mit der Bank' })).toContainText(
		'von Hand korrigiert'
	);
	await expect(main.getByLabel('Notiz (optional)')).toHaveValue(LONG);
	// A row of a statement stays on its account.
	await expect(main.getByLabel('Konto').locator('option')).toHaveCount(1);

	await openBooking(page, 'Backstube Nachbesserung');
	await openTab(page, 'Aktionen');
	await page.getByRole('button', { name: 'Buchung löschen' }).click();
	const confirm = page.getByRole('dialog', { name: 'Buchung löschen' });
	await expect(confirm).toContainText('Der nächste Import bringt sie nicht zurück.');
	await confirm.getByRole('button', { name: 'Löschen' }).click();
	await expect(page).toHaveURL(/\/buchungen$/);
	await openAccount(page, CARD);
	await expect(balance(page)).toHaveText(/−35,00\s€/);

	// The same file again: nothing new, the deleted row is named as such.
	await preview(page);
	await expect(page.getByText('von dir gelöscht')).toHaveCount(1);
	await expect(page.getByRole('listitem', { name: 'Zeile 3' })).toContainText('schon vorhanden');
	await expect(page.getByRole('button', { name: 'Übernehmen' })).toBeDisabled();
	await page.getByRole('button', { name: 'Abbrechen' }).click();

	// Restored from the trash it is a row of the statement again.
	await page.goto('/papierkorb');
	await page.getByRole('button', { name: /Backstube Nachbesserung.* wiederherstellen/ }).click();
	await expect(page.getByRole('status')).toContainText('ist wiederhergestellt');
	await preview(page);
	await expect(page.getByText('von dir gelöscht')).toHaveCount(0);
	await page.getByRole('button', { name: 'Abbrechen' }).click();
	await openAccount(page, CARD);
	await expect(balance(page)).toHaveText(/−47,50\s€/);
});

test('the accounts are put away', async ({ page }) => {
	// Other files count accounts and sums: these two are archived again.
	await login(page);
	for (const name of [CARD, GIRO]) {
		await openAccount(page, name);
		await openTab(page, 'Bearbeiten');
		await page.getByRole('button', { name: 'Archivieren' }).click();
		await expect(page.getByRole('status')).toContainText('Konto archiviert');
	}
});
