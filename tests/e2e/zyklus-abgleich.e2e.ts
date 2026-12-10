import { expect, test, type Page } from '@playwright/test';
import { openTab } from './reiter';
import { formatDay, todayBerlin } from '../../src/lib/dates';
import { addDays } from '../../src/lib/recurring';
import { nextBankDay } from '../../src/lib/bank-calendar';

// Reconciliation with the bank: bookings from the export get a green check; what lies in the
// imported period without being in the export has to be checked – it explains a balance that
// differs from the bank's.
test.describe.configure({ mode: 'serial' });

const ADMIN = { username: 'erika', password: 'sehr-geheim-123' };
const ACCOUNT = 'Abgleichkonto';
const IBAN = 'DE88123456780009990014';
const ITEM = 'Zeitung Abgleich';
const today = todayBerlin();
// The export covers the eight days up to yesterday; a bank day lies in there for certain.
const first = addDays(today, -8);
const last = addDays(today, -1);
const due = nextBankDay(addDays(today, -7));

const HEADER =
	'Bezeichnung Auftragskonto;IBAN Auftragskonto;BIC Auftragskonto;Bankname Auftragskonto;Buchungstag;Valutadatum;Name Zahlungsbeteiligter;IBAN Zahlungsbeteiligter;BIC (SWIFT-Code) Zahlungsbeteiligter;Buchungstext;Verwendungszweck;Betrag;Waehrung;Saldo nach Buchung;Bemerkung;Kategorie;Gekennzeichneter Umsatz;Glaeubiger ID;Mandatsreferenz';
const german = (day: string) => `${day.slice(8)}.${day.slice(5, 7)}.${day.slice(0, 4)}`;
const row = (day: string, payee: string, amount: string, balance: string) =>
	`Konto;${IBAN};GENODEF1XXX;Musterbank eG;${german(day)};${german(day)};${payee};DE51123456780009990098;;Kartenzahlung;Einkauf;${amount};EUR;${balance};;;;;`;
// The bank knows two payments; the newspaper and the kiosk are not among them.
const FILE = Buffer.from(
	[
		HEADER,
		row(last, 'Baecker Abgleich', '-12,00', '958,00'),
		row(first, 'Markt Abgleich', '-30,00', '970,00')
	].join('\r\n') + '\r\n',
	'latin1'
);

async function login(page: Page) {
	await page.context().clearCookies();
	await page.goto('/login');
	await page.getByLabel('Benutzername').fill(ADMIN.username);
	await page.getByLabel('Passwort', { exact: true }).fill(ADMIN.password);
	await page.getByRole('button', { name: 'Anmelden' }).click();
	await expect(page).toHaveURL('/');
}

async function openAccount(page: Page) {
	await page.goto('/konten');
	await page.getByRole('link', { name: new RegExp(ACCOUNT) }).click();
	await expect(page.getByRole('heading', { level: 1, name: ACCOUNT })).toBeVisible();
	return new URL(page.url()).pathname.split('/').at(-1)!;
}

const check = (page: Page) => page.getByRole('region', { name: 'Abgleich mit der Bank' });
const plain = (s: string | null) => (s ?? '').replace(/\u00a0/g, ' ');

let accountId = '';

test('bookings from the export are confirmed; the others explain the difference', async ({
	page
}) => {
	await login(page);
	await page.goto('/konten');
	await page.getByRole('button', { name: 'Konto anlegen' }).click();
	const sheet = page.getByRole('dialog', { name: 'Neues Konto' });
	await sheet.getByLabel('Name').fill(ACCOUNT);
	await sheet.getByLabel('IBAN (optional)').fill(IBAN);
	await sheet.getByLabel('Betrag in €').fill('1.000');
	await sheet.getByLabel('Stand am').fill(addDays(today, -30));
	await sheet.getByRole('button', { name: 'Anlegen' }).click();
	await expect(sheet).toBeHidden();

	// A recurring item whose due date has come (booked provisionally) …
	await page.goto('/dauerposten?konto=alle');
	await page.getByRole('button', { name: 'Dauerposten anlegen' }).click();
	const create = page.getByRole('dialog', { name: 'Neuer Dauerposten' });
	await create.getByLabel('Bezeichnung', { exact: true }).fill(ITEM);
	await create.getByLabel('Betrag in €').fill('20');
	await create.getByLabel('Konto').selectOption({ label: ACCOUNT });
	await create.getByLabel('Erste Fälligkeit').fill(due);
	await create.getByRole('button', { name: 'Anlegen' }).click();
	await expect(create).toBeHidden();
	// … and a payment entered by hand on a day the export covers.
	await page.goto('/buchungen');
	await page.getByRole('button', { name: 'Buchung erfassen' }).click();
	const booking = page.getByRole('dialog', { name: 'Neue Buchung' });
	await booking.getByLabel('Betrag in €').fill('5');
	await booking.getByLabel('Konto').selectOption({ label: ACCOUNT });
	await booking.getByLabel('Datum').fill(addDays(today, -5));
	await booking.getByLabel('Empfänger/Zahler (optional)').fill('Kiosk Abgleich');
	await booking.getByRole('button', { name: 'Buchen' }).click();
	await expect(booking).toBeHidden();

	accountId = await openAccount(page);
	// Nothing imported yet: nothing to compare.
	await expect(check(page)).toHaveCount(0);
	await page.getByRole('link', { name: 'CSV importieren' }).click();
	await page
		.getByLabel('CSV-Datei')
		.setInputFiles({ name: 'abgleich.csv', mimeType: 'text/csv', buffer: FILE });
	await page.getByRole('button', { name: 'Vorschau zeigen' }).click();
	await page.getByRole('button', { name: 'Übernehmen' }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Import übernommen' })).toBeVisible();

	// The account: 1.000 − 30 − 12 at the bank; the app also counts the newspaper and the kiosk.
	await openAccount(page);
	const region = check(page);
	await expect(region).toContainText(`Bank am ${formatDay(last)}`);
	expect(plain(await region.getByLabel('Saldo der Bank').textContent())).toContain('958,00 €');
	expect(
		plain(await region.getByLabel('Stand der App am Tag des Abgleichs').textContent())
	).toContain('933,00 €');
	expect(plain(await region.getByLabel('Differenz zur Bank').textContent())).toContain('−25,00 €');
	await expect(region).toContainText('entspricht genau den Buchungen, die nicht im Auszug');
	const open = region.getByRole('link', { name: /2 Buchungen nicht im Import/ });
	expect(plain(await open.textContent())).toContain('−25,00 €');

	// The list behind it: exactly these two, marked.
	await open.click();
	await expect(page.getByRole('heading', { level: 1, name: 'Buchungen' })).toBeVisible();
	const list = page.getByRole('main');
	await expect(list.locator('[data-bank="check"]')).toHaveCount(2);
	await expect(list.getByText('nicht im Import', { exact: true })).toHaveCount(2);
	await expect(list.getByRole('link', { name: /Kiosk Abgleich/ })).toHaveCount(1);
	await expect(list.getByRole('link', { name: new RegExp(ITEM) })).toHaveCount(1);
	await expect(page.getByRole('link', { name: 'Filter Nicht im Import entfernen' })).toBeVisible();

	// All bookings of the account: the two from the export carry the green check.
	await page.goto(`/buchungen?konto=${accountId}`);
	await expect(list.locator('[data-bank="confirmed"]')).toHaveCount(2);
	await expect(list.locator('[data-bank="check"]')).toHaveCount(2);
	// Nothing after the export yet, so no question mark.
	await expect(list.locator('[data-bank="pending"]')).toHaveCount(0);
	await list.getByRole('link', { name: /Baecker Abgleich/ }).click();
	await expect(page.getByRole('note', { name: 'Abgleich mit der Bank' })).toContainText(
		`Von der Bank gebucht · Import vom ${formatDay(today)}`
	);

	// The overview points to the account.
	await page.goto('/');
	await expect(
		page
			.getByRole('region', { name: 'Nicht im Import' })
			.getByRole('link', { name: new RegExp(ACCOUNT) })
	).toContainText('2 Buchungen zu prüfen');
});

test('once the open bookings are settled the balance agrees with the bank', async ({ page }) => {
	await login(page);
	// The kiosk was a mistake: delete it.
	await page.goto(`/buchungen?konto=${accountId}&abgleich=pruefen`);
	await page
		.getByRole('main')
		.getByRole('link', { name: /Kiosk Abgleich/ })
		.click();
	await expect(page.getByRole('note', { name: 'Abgleich mit der Bank' })).toContainText(
		'Nicht im Import der Bank'
	);
	await openTab(page, 'Aktionen');
	await page.getByRole('button', { name: 'Buchung löschen' }).click();
	await page
		.getByRole('dialog', { name: 'Buchung löschen' })
		.getByRole('button', { name: 'Löschen' })
		.click();
	await expect(page).toHaveURL(/\/buchungen/);

	// The newspaper was not debited: take the provisional booking back.
	await page.goto(`/buchungen?konto=${accountId}&abgleich=pruefen`);
	await page
		.getByRole('main')
		.getByRole('link', { name: new RegExp(ITEM) })
		.click();
	await expect(page.getByRole('note', { name: 'Abgleich mit der Bank' })).toContainText(
		'Die Bank hat die Zahlung im importierten Zeitraum nicht gebucht.'
	);
	await page.getByRole('button', { name: 'Zurücknehmen' }).click();
	await page
		.getByRole('dialog', { name: 'Zurücknehmen' })
		.getByRole('button', { name: 'Zurücknehmen' })
		.click();
	await expect(page.getByRole('heading', { level: 1, name: ITEM })).toBeVisible();

	// A payment entered today waits for the next export: a question mark.
	await page.goto('/buchungen');
	await page.getByRole('button', { name: 'Buchung erfassen' }).click();
	const sheet = page.getByRole('dialog', { name: 'Neue Buchung' });
	await sheet.getByLabel('Betrag in €').fill('4');
	await sheet.getByLabel('Konto').selectOption({ label: ACCOUNT });
	await sheet.getByLabel('Empfänger/Zahler (optional)').fill('Eis Abgleich');
	await sheet.getByRole('button', { name: 'Buchen' }).click();
	await expect(sheet).toBeHidden();
	await page.goto(`/buchungen?konto=${accountId}`);
	const waiting = page.getByRole('main').getByRole('link', { name: /Eis Abgleich/ });
	await expect(waiting.locator('[data-bank="pending"]')).toHaveText('?');
	await expect(page.getByRole('main').locator('[data-bank="check"]')).toHaveCount(0);
	await waiting.click();
	await expect(page.getByRole('note', { name: 'Abgleich mit der Bank' })).toContainText(
		'Noch nicht von der Bank bestätigt.'
	);

	await openAccount(page);
	const region = check(page);
	await expect(region.getByLabel('Differenz zur Bank')).toContainText('keine');
	await expect(region).toContainText('Der Stand stimmt mit der Bank überein.');
	await expect(region.getByRole('link', { name: /nicht im Import/ })).toHaveCount(0);
	await page.goto('/');
	await expect(
		page
			.getByRole('region', { name: 'Nicht im Import' })
			.getByRole('link', { name: new RegExp(ACCOUNT) })
	).toHaveCount(0);
});
