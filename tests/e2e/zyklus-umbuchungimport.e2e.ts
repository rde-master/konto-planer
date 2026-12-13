import { expect, test, type Page } from '@playwright/test';
import { openTab } from './reiter';
import { todayBerlin } from '../../src/lib/dates';
import { addDays } from '../../src/lib/recurring';
import { nextBankDay } from '../../src/lib/bank-calendar';

// A transfer whose payments came in by import on both accounts: the giro account's import
// suggested the item (as an expense, the other account was not in the app yet), the receiving
// account was added later – with an opening date after the payments – and imported its history.
// Once the item is a transfer, every payment faces the bank's row on the receiving account.
test.describe.configure({ mode: 'serial' });

const ADMIN = { username: 'erika', password: 'sehr-geheim-123' };
const GIRO = 'Paargiro';
const GIRO_IBAN = 'DE93123456780009990021';
const HOUSE = 'Paarhaus';
const HOUSE_IBAN = 'DE66123456780009990022';
const PAYEE = 'Hauskasse Muster';
const today = todayBerlin();

/** The 10th of the month `back` months before this one. */
function tenth(back: number) {
	const d = new Date(`${today.slice(0, 7)}-01T12:00:00Z`);
	d.setUTCMonth(d.getUTCMonth() - back);
	return `${d.toISOString().slice(0, 7)}-10`;
}
const PAID = [tenth(3), tenth(2), tenth(1)];
// The receiving bank books a day later – once five days later (beyond the import's ±3 days,
// so its import added a counter booking of its own on the giro account).
// This month's due date may have come already: booked provisionally on both sides.
const THIS_MONTH = nextBankDay(`${today.slice(0, 7)}-10`) <= today ? 1 : 0;
const RECEIVED = [addDays(PAID[0], 1), addDays(PAID[1], 5), addDays(PAID[2], 1)];

const HEADER =
	'Bezeichnung Auftragskonto;IBAN Auftragskonto;BIC Auftragskonto;Bankname Auftragskonto;Buchungstag;Valutadatum;Name Zahlungsbeteiligter;IBAN Zahlungsbeteiligter;BIC (SWIFT-Code) Zahlungsbeteiligter;Buchungstext;Verwendungszweck;Betrag;Waehrung;Saldo nach Buchung;Bemerkung;Kategorie;Gekennzeichneter Umsatz;Glaeubiger ID;Mandatsreferenz';
const german = (day: string) => `${day.slice(8)}.${day.slice(5, 7)}.${day.slice(0, 4)}`;

type Row = { day: string; payee: string; iban: string; amount: string; balance: string };

/** A bank export: Windows-1252, newest row first. */
function exportFile(iban: string, rows: Row[]) {
	const lines = [...rows]
		.reverse()
		.map(
			(r) =>
				`Konto;${iban};GENODEF1XXX;Musterbank eG;${german(r.day)};${german(r.day)};${r.payee};${r.iban};;Dauerauftrag;Haushalt;${r.amount};EUR;${r.balance};;;;;`
		);
	return {
		name: 'umsaetze.csv',
		mimeType: 'text/csv',
		buffer: Buffer.from([HEADER, ...lines].join('\r\n') + '\r\n', 'latin1')
	};
}

async function login(page: Page) {
	await page.context().clearCookies();
	await page.goto('/login');
	await page.getByLabel('Benutzername').fill(ADMIN.username);
	await page.getByLabel('Passwort', { exact: true }).fill(ADMIN.password);
	await page.getByRole('button', { name: 'Anmelden' }).click();
	await expect(page).toHaveURL('/');
}

async function createAccount(page: Page, name: string, iban: string, opening: string) {
	await page.goto('/konten');
	await page.getByRole('button', { name: 'Konto anlegen' }).click();
	const sheet = page.getByRole('dialog', { name: 'Neues Konto' });
	await sheet.getByLabel('Name').fill(name);
	await sheet.getByLabel('IBAN (optional)').fill(iban);
	await sheet.getByLabel('Betrag in €').fill('3.000');
	await sheet.getByLabel('Stand am').fill(opening);
	await sheet.getByRole('button', { name: 'Anlegen' }).click();
	await expect(sheet).toBeHidden();
}

async function upload(page: Page, account: string, file: ReturnType<typeof exportFile>) {
	await page.goto('/konten');
	await page.getByRole('link', { name: new RegExp(account) }).click();
	await page.getByRole('link', { name: 'CSV importieren' }).click();
	await page.getByLabel('CSV-Datei').setInputFiles(file);
	await page.getByRole('button', { name: 'Vorschau zeigen' }).click();
}

test('the giro import suggests the item, the receiving account imports its history', async ({
	page
}) => {
	await login(page);
	await createAccount(page, GIRO, GIRO_IBAN, addDays(PAID[0], -30));
	await upload(
		page,
		GIRO,
		exportFile(
			GIRO_IBAN,
			PAID.map((day, i) => ({
				day,
				payee: PAYEE,
				iban: HOUSE_IBAN,
				amount: '-700,00',
				balance: `${2300 - 700 * i}.00`.replace('.', ',')
			}))
		)
	);
	await page.getByRole('checkbox', { name: `${PAYEE} als Dauerposten anlegen` }).check();
	await page.getByRole('button', { name: 'Übernehmen' }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Import übernommen' })).toBeVisible();

	// The receiving account starts after the payments; its export reaches back.
	await createAccount(page, HOUSE, HOUSE_IBAN, addDays(today, -3));
	await upload(
		page,
		HOUSE,
		exportFile(
			HOUSE_IBAN,
			RECEIVED.map((day, i) => ({
				day,
				payee: 'Erika Muster',
				iban: GIRO_IBAN,
				amount: '700,00',
				balance: `${700 * (i + 1)},00`
			}))
		)
	);
	await page.getByRole('button', { name: 'Übernehmen' }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Import übernommen' })).toBeVisible();
});

test('as a transfer, each payment faces the row of the receiving bank', async ({ page }) => {
	await login(page);
	await page.goto('/dauerposten?konto=alle');
	await page
		.getByRole('link', { name: new RegExp(PAYEE) })
		.first()
		.click();
	await openTab(page, 'Bearbeiten');
	const edit = page.getByRole('main');
	await edit.getByText('Umbuchung', { exact: true }).click();
	await edit.getByLabel('Von Konto').selectOption({ label: GIRO });
	await edit.getByLabel('Auf Konto').selectOption({ label: HOUSE });
	await edit.getByRole('button', { name: 'Sichern', exact: true }).click();
	await expect(page.getByText('Änderungen gesichert.')).toBeVisible();

	await openTab(page, 'Buchungen');
	const pairs = page.locator('[data-transfer-pair]');
	await expect(pairs).toHaveCount(3 + THIS_MONTH);
	await expect(page.locator('[data-item-booking-missing]')).toHaveCount(0);
	// The imported payments: both sides are rows of the banks – green checks.
	const imported = pairs.filter({ hasNotText: 'vorläufig' });
	await expect(imported).toHaveCount(3);
	await expect(imported.locator('[data-item-booking="in"] [data-bank="confirmed"]')).toHaveCount(3);
	await expect(imported.locator('[data-item-booking="out"] [data-bank="confirmed"]')).toHaveCount(
		3
	);
	await expect(imported.locator('[data-item-booking="in"]').first()).toContainText(`Auf ${HOUSE}`);

	// The counter booking the receiving import had added on the giro account is gone: the
	// giro account pays each month once.
	await page.goto('/konten');
	await page.getByRole('link', { name: new RegExp(GIRO) }).click();
	await expect(page).toHaveURL(/\/konten\/[0-9a-f-]{36}/);
	const id = new URL(page.url()).pathname.split('/').at(-1)!;
	await page.goto(`/buchungen?konto=${id}`);
	await expect(page.getByRole('main').getByRole('link', { name: /700,00/ })).toHaveCount(
		3 + THIS_MONTH
	);
});

test('cleanup: the accounts are archived', async ({ page }) => {
	await login(page);
	for (const name of [GIRO, HOUSE]) {
		await page.goto('/konten');
		await page.getByRole('link', { name: new RegExp(name) }).click();
		await openTab(page, 'Bearbeiten');
		await page.getByRole('button', { name: 'Archivieren' }).click();
		await expect(page.getByRole('status')).toContainText('Konto archiviert');
	}
});
