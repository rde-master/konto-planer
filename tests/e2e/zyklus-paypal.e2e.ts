import { expect, test, type Page } from '@playwright/test';
import { openTab } from './reiter';
import { todayBerlin } from '../../src/lib/dates';
import { addDays } from '../../src/lib/recurring';

// Recurring items paid through PayPal: PayPal debits everything under its own name, IBAN and
// mandate – the import tells the items apart by the merchant in the purpose.
test.describe.configure({ mode: 'serial' });

const ADMIN = { username: 'erika', password: 'sehr-geheim-123' };
const ACCOUNT = 'Bezahlkonto';
const IBAN = 'DE18123456780009990013';
// Invented stand-ins for PayPal's own data, the same on every debit.
const PAYPAL = 'PayPal Europe S.a.r.l. et Cie S.C.A';
const PAYPAL_IBAN = 'DE24123456780009990099';
const MANDATE = '4TESTMANDAT01';
const CREDITOR = 'LU96ZZZ0000000000000000058';
const MUSIC = 'Musik Bezahl';
const FILMS = 'Kinowelt';
const SHOP = 'Buchladen Bezahl';
const today = todayBerlin();

const HEADER =
	'Bezeichnung Auftragskonto;IBAN Auftragskonto;BIC Auftragskonto;Bankname Auftragskonto;Buchungstag;Valutadatum;Name Zahlungsbeteiligter;IBAN Zahlungsbeteiligter;BIC (SWIFT-Code) Zahlungsbeteiligter;Buchungstext;Verwendungszweck;Betrag;Waehrung;Saldo nach Buchung;Bemerkung;Kategorie;Gekennzeichneter Umsatz;Glaeubiger ID;Mandatsreferenz';
const german = (day: string) => `${day.slice(8)}.${day.slice(5, 7)}.${day.slice(0, 4)}`;
/** A debit by PayPal for a purchase at `merchant`. */
const debit = (day: string, merchant: string, amount: string, balance: string) =>
	`Konto;${IBAN};GENODEF1XXX;Musterbank eG;${german(day)};${german(day)};${PAYPAL};${PAYPAL_IBAN};;Lastschrift;PP.6789.PP . ${merchant}, Ihr Einkauf bei ${merchant};${amount};EUR;${balance};;;;${CREDITOR};${MANDATE}`;
// Newest first, as the bank writes it: a single purchase and the two subscriptions.
const FILE = Buffer.from(
	[
		HEADER,
		debit(addDays(today, -2), SHOP, '-24,90', '450,12'),
		debit(addDays(today, -3), 'TONSTROM AB', '-10,99', '475,02'),
		debit(addDays(today, -3), 'KINOWELT DIGITAL', '-13,99', '486,01')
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

async function createItem(page: Page, name: string, amount: string, payee?: string) {
	await page.goto('/dauerposten?konto=alle');
	await page.getByRole('button', { name: 'Dauerposten anlegen' }).click();
	const create = page.getByRole('dialog', { name: 'Neuer Dauerposten' });
	await create.getByLabel('Bezeichnung', { exact: true }).fill(name);
	await create.getByLabel('Betrag in €').fill(amount);
	await create.getByLabel('Konto').selectOption({ label: ACCOUNT });
	await create.getByLabel('Erste Fälligkeit').fill(addDays(today, -4));
	if (payee) await create.getByLabel('Empfänger (optional)').fill(payee);
	await create.getByRole('button', { name: 'Anlegen' }).click();
	await expect(create).toBeHidden();
}

let accountId = '';

test('the import tells items paid through PayPal apart by the merchant', async ({ page }) => {
	await login(page);
	await page.goto('/konten');
	await page.getByRole('button', { name: 'Konto anlegen' }).click();
	const sheet = page.getByRole('dialog', { name: 'Neues Konto' });
	await sheet.getByLabel('Name').fill(ACCOUNT);
	await sheet.getByLabel('IBAN (optional)').fill(IBAN);
	await sheet.getByLabel('Betrag in €').fill('500');
	await sheet.getByLabel('Stand am').fill(addDays(today, -40));
	await sheet.getByRole('button', { name: 'Anlegen' }).click();
	await expect(sheet).toBeHidden();

	// One item knows its merchant as the payee, the other by its own name.
	await createItem(page, MUSIC, '10,99', 'Tonstrom');
	await createItem(page, FILMS, '13,99');

	await page.goto('/konten');
	await page.getByRole('link', { name: new RegExp(ACCOUNT) }).click();
	await expect(page.getByRole('heading', { level: 1, name: ACCOUNT })).toBeVisible();
	accountId = new URL(page.url()).pathname.split('/').at(-1)!;
	await page.getByRole('link', { name: 'CSV importieren' }).click();
	await page
		.getByLabel('CSV-Datei')
		.setInputFiles({ name: 'paypal.csv', mimeType: 'text/csv', buffer: FILE });
	await page.getByRole('button', { name: 'Vorschau zeigen' }).click();

	// Same payee, IBAN and mandate on all three rows – the purpose decides.
	await expect(page.getByRole('listitem', { name: 'Zeile 2' })).toContainText('neu');
	await expect(page.getByRole('listitem', { name: 'Zeile 3' })).toContainText(
		`Dauerposten „${MUSIC}“`
	);
	await expect(page.getByRole('listitem', { name: 'Zeile 4' })).toContainText(
		`Dauerposten „${FILMS}“`
	);
	await page.getByRole('button', { name: 'Übernehmen' }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Import übernommen' })).toBeVisible();

	// The real payments took the place of the provisional ones: three bookings, none twice.
	await page.goto(`/buchungen?konto=${accountId}`);
	const list = page.getByRole('main');
	await expect(list.getByRole('link', { name: /PayPal/ })).toHaveCount(3);
	// The merchant is the title, PayPal stands below it.
	await expect(
		list.getByRole('link', { name: new RegExp(`${SHOP} über PayPal.*24,90`) })
	).toHaveCount(1);
	await expect(list.getByText('vorläufig')).toHaveCount(0);
	await expect(
		list.getByRole('link', { name: new RegExp(`Dauerposten ${MUSIC}.*10,99`) })
	).toHaveCount(1);
	await expect(
		list.getByRole('link', { name: new RegExp(`Dauerposten ${FILMS}.*13,99`) })
	).toHaveCount(1);
});

test('a PayPal purchase becomes an item of its merchant, without PayPal’s IBAN and mandate', async ({
	page
}) => {
	await login(page);
	await page.goto(`/buchungen?konto=${accountId}`);
	await page
		.getByRole('main')
		.getByRole('link', { name: /PayPal.*24,90/ })
		.click();
	await openTab(page, 'Aktionen');
	await page.getByRole('button', { name: 'Dauerposten daraus machen' }).click();
	const form = page.getByRole('dialog', { name: 'Neuer Dauerposten' });
	await expect(form.getByLabel('Bezeichnung', { exact: true })).toHaveValue(SHOP);
	await expect(form.getByLabel('Empfänger (optional)')).toHaveValue(SHOP);
	await expect(form.getByLabel('IBAN (optional)')).toHaveValue('');
	await expect(form.getByLabel('Mandatsreferenz (optional)')).toHaveValue('');
});

async function book(page: Page, payee: string, amount: string) {
	await page.goto('/buchungen');
	await page.getByRole('button', { name: 'Buchung erfassen' }).click();
	const sheet = page.getByRole('dialog', { name: 'Neue Buchung' });
	await sheet.getByLabel('Betrag in €').fill(amount);
	await sheet.getByLabel('Konto').selectOption({ label: ACCOUNT });
	await sheet.getByLabel('Empfänger/Zahler (optional)').fill(payee);
	await sheet.getByRole('button', { name: 'Buchen' }).click();
	await expect(sheet).toBeHidden();
}

test('further bookings are found and assigned from the recurring item', async ({ page }) => {
	await login(page);
	// Two more payments without an item: one names the merchant, the other does not.
	await book(page, 'TONSTROM AB', '11,49');
	await book(page, 'Zeitschrift Bezahl', '7');

	await page.goto('/dauerposten?konto=alle');
	await page
		.getByRole('region', { name: ACCOUNT })
		.getByRole('link', { name: new RegExp(MUSIC) })
		.click();
	await expect(page.getByRole('heading', { level: 1, name: MUSIC })).toBeVisible();
	await openTab(page, 'Buchungen');
	await expect(page.getByRole('region', { name: 'Buchungen', exact: true })).toContainText(
		'1 Buchung'
	);
	await page.getByRole('link', { name: 'Buchungen suchen und zuordnen' }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Buchungen zuordnen' })).toBeVisible();

	// What looks like a payment of the item comes first; the rest is listed below.
	const fits = page.getByRole('region', { name: 'Passt zum Dauerposten' });
	const others = page.getByRole('region', { name: 'Weitere Buchungen' });
	await expect(fits.getByRole('listitem')).toHaveCount(1);
	await expect(fits.getByRole('listitem')).toContainText('TONSTROM AB');
	await expect(fits.getByRole('listitem')).toContainText('Name passt');
	// The single PayPal purchase shows its merchant.
	await expect(others).toContainText(`${SHOP} · PayPal`);
	await expect(others).toContainText('Zeitschrift Bezahl');

	// The search narrows the list down.
	await page.getByRole('searchbox', { name: 'Buchungen suchen' }).fill('Zeitschrift');
	await page.getByRole('searchbox', { name: 'Buchungen suchen' }).press('Enter');
	await expect(others.getByRole('listitem')).toHaveCount(1);
	await expect(fits).toHaveCount(0);
	await page.getByRole('searchbox', { name: 'Buchungen suchen' }).fill('');
	await page.getByRole('searchbox', { name: 'Buchungen suchen' }).press('Enter');
	await expect(fits.getByRole('listitem')).toHaveCount(1);

	// Only the others; ordered by amount, the bookings form one list.
	const show = page.getByRole('navigation', { name: 'Buchungen anzeigen' });
	await expect(show.getByRole('link', { name: /^Passend 1/ })).toBeVisible();
	await show.getByRole('link', { name: /^Weitere/ }).click();
	await expect(page).toHaveURL(/zeigen=weitere/);
	await expect(fits).toHaveCount(0);
	await expect(others).toContainText('Zeitschrift Bezahl');
	await page.getByLabel('Sortieren nach').selectOption({ label: 'Größter Betrag' });
	await expect(page).toHaveURL(/sortierung=betrag/);
	const flat = page.getByRole('region', { name: 'Buchungen', exact: true });
	await expect(flat).toContainText('Zeitschrift Bezahl');
	await expect(flat.locator('[data-candidate="name"]')).toHaveCount(0);
	// A period without bookings.
	await page.getByLabel('Gebucht ab').fill(addDays(today, 1));
	await expect(page.getByText('Keine Buchungen gefunden')).toBeVisible();
	await page.getByRole('link', { name: 'Filter zurücksetzen' }).click();
	await expect(page).not.toHaveURL(/zeigen=|von=/);
	await page.getByLabel('Sortieren nach').selectOption({ label: 'Passende zuerst' });
	await expect(fits.getByRole('listitem')).toHaveCount(1);

	// Nothing ticked, nothing to assign.
	const bar = page.getByRole('group', { name: 'Auswahl' });
	await expect(bar).toContainText('Nichts ausgewählt');
	await expect(bar.getByRole('button', { name: 'Zuordnen' })).toBeDisabled();
	await fits.getByRole('button', { name: 'Alle auswählen' }).click();
	await expect(bar).toContainText('Eine Buchung ausgewählt');
	await expect(bar.locator('[data-selection-sum]')).toContainText(/zusammen\s−/);
	await bar.getByRole('button', { name: 'Zuordnen' }).click();
	await expect(page.getByRole('status')).toContainText(`Eine Buchung „${MUSIC}“ zugeordnet.`);
	// It is gone from the list; the others stay.
	await expect(fits).toHaveCount(0);
	await expect(others).toContainText('Zeitschrift Bezahl');

	// Back at the item: the booking is listed there now.
	await page.getByRole('link', { name: 'Zum Dauerposten' }).click();
	await expect(page.getByRole('heading', { level: 1, name: MUSIC })).toBeVisible();
	await openTab(page, 'Buchungen');
	const booked = page.getByRole('region', { name: 'Buchungen', exact: true });
	await expect(booked).toContainText('2 Buchungen');
	await expect(booked.getByRole('link', { name: /11,49/ })).toHaveCount(1);
});
