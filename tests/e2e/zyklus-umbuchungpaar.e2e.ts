import { expect, test, type Page } from '@playwright/test';
import postgres from 'postgres';
import { openTab } from './reiter';
import { todayBerlin } from '../../src/lib/dates';
import { addDays } from '../../src/lib/recurring';
import { nextBankDay } from '../../src/lib/bank-calendar';

// A transfer booked without its recurring item (by hand with "Umbuchung auf/von", or by the
// import at the IBAN of an own account) is a pair: debit and counter booking. A transfer item
// between the same accounts takes the pair as its payment – by itself when the amount fits, by
// hand otherwise; released, both sides are free again.
test.describe.configure({ mode: 'serial' });

const ADMIN = { username: 'erika', password: 'sehr-geheim-123' };
const GIRO = 'Zuordgiro';
const HOUSE = 'Zuordhaus';
const RENT = 'Paarmiete';
const RATE = 'Paarrate';
/** Giro account that receives a transfer which was an expense of its own before. */
const TILL = 'Zuordkasse';
const FEE = 'Hausgeld Paar';
const DATABASE_URL =
	process.env.E2E_DATABASE_URL ??
	'postgres://kontoplaner:kontoplaner@localhost:5432/kontoplaner_e2e';
const today = todayBerlin();
const start = addDays(today, -5);
// The first due date is booked on its bank day (at the latest today).
const paid = nextBankDay(start);

async function login(page: Page) {
	await page.context().clearCookies();
	await page.goto('/login');
	await page.getByLabel('Benutzername').fill(ADMIN.username);
	await page.getByLabel('Passwort', { exact: true }).fill(ADMIN.password);
	await page.getByRole('button', { name: 'Anmelden' }).click();
	await expect(page).toHaveURL('/');
}

async function createAccount(page: Page, name: string, savings: boolean) {
	await page.goto('/konten');
	await page.getByRole('button', { name: 'Konto anlegen' }).click();
	const sheet = page.getByRole('dialog', { name: 'Neues Konto' });
	if (savings) await sheet.getByText('Sparbuch', { exact: true }).click();
	await sheet.getByLabel('Name').fill(name);
	await sheet.getByLabel('Betrag in €').fill('2.000');
	await sheet.getByLabel('Stand am').fill(addDays(today, -40));
	await sheet.getByRole('button', { name: 'Anlegen' }).click();
	await expect(sheet).toBeHidden();
}

/** A transfer from the giro account to the house account, booked by hand. */
async function bookTransfer(page: Page, amount: string, payee: string) {
	await page.goto('/buchungen');
	await page.getByRole('button', { name: 'Buchung erfassen' }).click();
	const sheet = page.getByRole('dialog', { name: 'Neue Buchung' });
	await sheet.getByLabel('Betrag in €').fill(amount);
	await sheet.getByLabel('Konto').selectOption({ label: GIRO });
	await sheet.getByLabel('Datum').fill(paid);
	await sheet.getByLabel('Empfänger/Zahler (optional)').fill(payee);
	await sheet.getByLabel('Umbuchung auf/von').selectOption({ label: HOUSE });
	await sheet.getByRole('button', { name: 'Buchen' }).click();
	await expect(sheet).toBeHidden();
}

async function createTransferItem(page: Page, name: string, amount: string) {
	await page.goto('/dauerposten?konto=alle');
	await page.getByRole('button', { name: 'Dauerposten anlegen' }).click();
	const sheet = page.getByRole('dialog', { name: 'Neuer Dauerposten' });
	await sheet.getByText('Umbuchung', { exact: true }).click();
	await sheet.getByLabel('Bezeichnung', { exact: true }).fill(name);
	await sheet.getByLabel('Betrag in €').fill(amount);
	await sheet.getByLabel('Von Konto').selectOption({ label: GIRO });
	await sheet.getByLabel('Auf Konto').selectOption({ label: HOUSE });
	await sheet.getByLabel('Erste Fälligkeit').fill(start);
	await sheet.getByRole('button', { name: 'Anlegen' }).click();
	await expect(sheet).toBeHidden();
}

async function openItem(page: Page, name: string) {
	await page.goto('/dauerposten?konto=alle');
	await page
		.getByRole('link', { name: new RegExp(name) })
		.first()
		.click();
	await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
	await openTab(page, 'Buchungen');
	return page.locator('[data-transfer-pair]');
}

/** The giro account's side of a transfer, from its account's list. */
async function openSide(page: Page, account: string, amount: string) {
	await page.goto('/konten');
	await page.getByRole('link', { name: new RegExp(account) }).click();
	await expect(page).toHaveURL(/\/konten\/[0-9a-f-]{36}/);
	const id = /konten\/([0-9a-f-]{36})/.exec(page.url())![1];
	await page.goto(`/buchungen?konto=${id}`);
	await page
		.getByRole('main')
		.getByRole('link', { name: new RegExp(amount) })
		.click();
}

test('setup: a giro and a savings account', async ({ page }) => {
	await login(page);
	await createAccount(page, GIRO, false);
	await createAccount(page, HOUSE, true);
});

test('a transfer booked before its item is the payment of the item, both sides', async ({
	page
}) => {
	await login(page);
	await bookTransfer(page, '700', 'Miete Hauskonto');
	await createTransferItem(page, RENT, '700');

	// The 700 € debit and its counter booking are the first payment: nothing provisional.
	const pairs = await openItem(page, RENT);
	await expect(pairs).toHaveCount(1);
	await expect(pairs.locator('[data-item-booking="out"]')).toContainText(/−700,00\s€/);
	await expect(pairs.locator('[data-item-booking="in"]')).toContainText(/\+700,00\s€/);
	await expect(pairs).not.toContainText('vorläufig');
	await expect(page.locator('[data-item-booking-missing]')).toHaveCount(0);
	// Booked once on each account: the provisional bookings are gone.
	await page.goto(`/buchungen?q=${RENT}`);
	await expect(
		page
			.getByRole('main')
			.getByRole('link', { name: /700,00/ })
			.filter({ hasText: 'vorläufig' })
	).toHaveCount(0);

	// Paid by the item, the pair is no longer released as a transfer of its own.
	await openSide(page, GIRO, '700,00');
	await openTab(page, 'Aktionen');
	await expect(page.getByRole('button', { name: 'Zuordnung lösen' })).toBeVisible();
	await expect(page.getByRole('button', { name: 'Umbuchung auflösen' })).toHaveCount(0);
});

test('a transfer with another amount is assigned by hand, both sides at once', async ({ page }) => {
	await login(page);
	await createTransferItem(page, RATE, '300');
	await bookTransfer(page, '320', 'Rate Hauskonto');

	// Not the planned amount: the due date stays provisional.
	let pairs = await openItem(page, RATE);
	await expect(pairs).toHaveCount(1);
	await expect(pairs).toContainText('vorläufig');

	// Both sides are listed; ticking both assigns the pair once.
	await page.getByRole('link', { name: 'Buchungen suchen und zuordnen' }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Buchungen zuordnen' })).toBeVisible();
	const others = page.getByRole('region', { name: 'Weitere Buchungen' });
	await expect(others.getByRole('listitem')).toHaveCount(2);
	await others.getByRole('button', { name: 'Alle auswählen' }).click();
	await page
		.getByRole('group', { name: 'Auswahl' })
		.getByRole('button', { name: 'Zuordnen' })
		.click();
	await expect(page.getByRole('status')).toContainText(`2 Buchungen „${RATE}“ zugeordnet.`);

	pairs = await openItem(page, RATE);
	await expect(pairs).toHaveCount(1);
	await expect(pairs.locator('[data-item-booking="out"]')).toContainText(/−320,00\s€/);
	await expect(pairs.locator('[data-item-booking="in"]')).toContainText(/\+320,00\s€/);
	await expect(pairs).not.toContainText('vorläufig');

	// Released at one side, both sides are free again and the due date is provisional.
	await openSide(page, GIRO, '320,00');
	await openTab(page, 'Aktionen');
	await page.getByRole('button', { name: 'Zuordnung lösen' }).click();
	const release = page.getByRole('dialog', { name: 'Zuordnung lösen' });
	await release.getByRole('button', { name: 'Lösen' }).click();
	await expect(release).toBeHidden();
	pairs = await openItem(page, RATE);
	await expect(pairs).toHaveCount(1);
	await expect(pairs).toContainText('vorläufig');
	await expect(pairs).not.toContainText('320,00');

	// Assigned again at the receiving side: the paying side comes along.
	await openSide(page, HOUSE, '320,00');
	await openTab(page, 'Aktionen');
	await page.getByRole('button', { name: 'Dauerposten zuordnen' }).click();
	const assign = page.getByRole('dialog', { name: 'Dauerposten zuordnen' });
	await assign.getByLabel('Dauerposten').selectOption({ label: RATE });
	await assign.getByRole('button', { name: 'Zuordnen' }).click();
	await expect(assign).toBeHidden();
	pairs = await openItem(page, RATE);
	await expect(pairs).toHaveCount(1);
	await expect(pairs.locator('[data-item-booking="out"]')).toContainText(/−320,00\s€/);
	await expect(pairs).not.toContainText('vorläufig');
});

/** The receiving side of the item's pair must never be a debit. */
async function expectReceivingOnly(page: Page) {
	const pairs = await openItem(page, FEE);
	await expect(pairs).toHaveCount(1);
	const into = pairs.locator('[data-item-booking="in"]');
	await expect(into).toContainText(/\+700,00\s€/);
	await expect(into).not.toContainText('−700,00');
	await expect(pairs.locator('[data-item-booking="out"]')).toContainText(`Von ${GIRO}`);
	// The debit on the receiving account belongs to nothing any more.
	await page.goto(`/buchungen?q=${encodeURIComponent(FEE)}`);
	const debit = page
		.getByRole('main')
		.getByRole('link', { name: /700,00/ })
		.filter({ hasText: TILL })
		.filter({ hasNotText: 'vorläufig' });
	await expect(debit).toHaveCount(1);
	await expect(debit).not.toHaveAttribute('data-recurring');
}

test('a debit on the receiving account never counts for a transfer', async ({ page }) => {
	await login(page);
	await createAccount(page, TILL, false);
	// An expense of the till account, paid from there …
	await page.goto('/buchungen');
	await page.getByRole('button', { name: 'Buchung erfassen' }).click();
	const sheet = page.getByRole('dialog', { name: 'Neue Buchung' });
	await sheet.getByLabel('Betrag in €').fill('700');
	await sheet.getByLabel('Konto').selectOption({ label: TILL });
	await sheet.getByLabel('Datum').fill(paid);
	await sheet.getByLabel('Empfänger/Zahler (optional)').fill(FEE);
	await sheet.getByRole('button', { name: 'Buchen' }).click();
	await expect(sheet).toBeHidden();
	await page.goto(`/buchungen?q=${encodeURIComponent(FEE)}`);
	await page
		.getByRole('main')
		.getByRole('link', { name: /700,00/ })
		.click();
	await openTab(page, 'Aktionen');
	await page.getByRole('button', { name: 'Dauerposten daraus machen' }).click();
	const form = page.getByRole('dialog', { name: 'Neuer Dauerposten' });
	await form.getByRole('button', { name: 'Anlegen' }).click();
	await expect(page.getByRole('heading', { level: 1, name: FEE })).toBeVisible();

	// … becomes a transfer from the giro account to it: the till account only receives.
	await openTab(page, 'Bearbeiten');
	const edit = page.getByRole('main');
	await edit.getByText('Umbuchung', { exact: true }).click();
	await edit.getByLabel('Von Konto').selectOption({ label: GIRO });
	await edit.getByLabel('Auf Konto').selectOption({ label: TILL });
	await edit.getByRole('button', { name: 'Sichern', exact: true }).click();
	await expect(page.getByText('Änderungen gesichert.')).toBeVisible();
	await expectReceivingOnly(page);

	// Data from before the fix: the debit stands as the receiving side. The next sync (here:
	// saving the item) releases it again.
	const sql = postgres(DATABASE_URL, { onnotice: () => {} });
	const [{ id: itemId }] = await sql<
		{ id: string }[]
	>`select id from recurring_items where name = ${FEE}`;
	const [{ id: debitId }] = await sql<
		{ id: string }[]
	>`select id from bookings where counterparty = ${FEE} and source = 'manual'`;
	const [due] = await sql<
		{ id: string; target_booking_id: string }[]
	>`select id, target_booking_id from due_items where recurring_id = ${itemId}`;
	await sql`update due_items set target_booking_id = ${debitId}, status = 'booked' where id = ${due.id}`;
	await sql`delete from bookings where id = ${due.target_booking_id} and source = 'provisional'`;
	await sql`update bookings set recurring_id = ${itemId} where id = ${debitId}`;
	await sql.end();
	await openItem(page, FEE);
	await expect(page.locator('[data-item-booking="in"]')).toContainText('−700,00');
	await openTab(page, 'Bearbeiten');
	await page.getByRole('main').getByRole('button', { name: 'Sichern', exact: true }).click();
	await expect(page.getByText('Änderungen gesichert.')).toBeVisible();
	await expectReceivingOnly(page);
});

test('cleanup: the accounts are archived', async ({ page }) => {
	await login(page);
	for (const name of [GIRO, HOUSE, TILL]) {
		await page.goto('/konten');
		await page.getByRole('link', { name: new RegExp(name) }).click();
		await openTab(page, 'Bearbeiten');
		await page.getByRole('button', { name: 'Archivieren' }).click();
		await expect(page.getByRole('status')).toContainText('Konto archiviert');
	}
});
