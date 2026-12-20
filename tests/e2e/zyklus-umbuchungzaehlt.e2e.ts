import { expect, test, type Page } from '@playwright/test';
import { openTab } from './reiter';
import { todayBerlin } from '../../src/lib/dates';
import { addDays } from '../../src/lib/recurring';
import { nextBankDay } from '../../src/lib/bank-calendar';

// A transfer between own accounts counts as an expense where the money leaves and as income
// where it arrives – in the reports of one account and of all accounts, with its category. Whoever
// may edit either account may change it; "Geplante Zahlungen" plans a one-time transfer.
test.describe.configure({ mode: 'serial' });

const ADMIN = { username: 'erika', password: 'sehr-geheim-123' };
const TARA = { name: 'Tara Ziel', username: 'tara', password: 'tara-passwort-1' };
const GIRO = 'Zählgiro';
const SAVINGS = 'Zählsparbuch';
const CATEGORY = 'Zählsparen';
const ITEM = 'Zählrate';
const ONCE = 'Zählbonus';
const CONVERTED = 'Zählwandel';
/** Giro account that receives the converted transfer (its payment is booked already). */
const HOUSE = 'Zählhaus';
/** Transfer booked by hand that becomes a recurring item. */
const PLAN = 'Zählsparplan';
const today = todayBerlin();
const start = addDays(today, -5);
// The provisional booking lies on the next bank day (at the latest yesterday).
const month = nextBankDay(start).slice(0, 7);

async function login(page: Page, user: { username: string; password: string }) {
	await page.context().clearCookies();
	await page.goto('/login');
	await page.getByLabel('Benutzername').fill(user.username);
	await page.getByLabel('Passwort', { exact: true }).fill(user.password);
	await page.getByRole('button', { name: 'Anmelden' }).click();
	await expect(page).toHaveURL('/');
}

async function createAccount(page: Page, name: string, savings: boolean) {
	await page.goto('/konten');
	await page.getByRole('button', { name: 'Konto anlegen' }).click();
	const sheet = page.getByRole('dialog', { name: 'Neues Konto' });
	if (savings) await sheet.getByText('Sparbuch', { exact: true }).click();
	await sheet.getByLabel('Name').fill(name);
	await sheet.getByLabel('Betrag in €').fill('1.000');
	await sheet.getByLabel('Stand am').fill(addDays(today, -40));
	await sheet.getByRole('button', { name: 'Anlegen' }).click();
	await expect(sheet).toBeHidden();
}

/** Id of an account from the address of its page. */
async function accountId(page: Page, name: string) {
	await page.goto('/konten');
	await page.getByRole('link', { name: new RegExp(name) }).click();
	await expect(page).toHaveURL(/\/konten\/[0-9a-f-]{36}/);
	return /konten\/([0-9a-f-]{36})/.exec(page.url())![1];
}

function group(page: Page, account: string) {
	return page.getByRole('region', { name: account, exact: true });
}

/** The month of the booking in "Ein/Aus" of the chosen accounts. */
async function inOut(page: Page, konto: string) {
	await page.goto(`/auswertungen?ansicht=einaus&konto=${konto}`);
	return page.locator(`[data-drill-month="${month}"]`);
}

test('setup: two accounts, a category and a user who may edit only the savings account', async ({
	page
}) => {
	await login(page, ADMIN);
	await createAccount(page, GIRO, false);
	await createAccount(page, SAVINGS, true);

	await page.goto('/kategorien');
	await page.getByRole('button', { name: 'Kategorie anlegen' }).click();
	const cat = page.getByRole('dialog', { name: 'Neue Kategorie' });
	await cat.getByLabel('Name').fill(CATEGORY);
	await cat.getByTitle('Gelb').click();
	await cat.getByRole('button', { name: 'Anlegen' }).click();
	await expect(cat).toBeHidden();

	await page.goto('/einstellungen/benutzer');
	await page.getByRole('button', { name: 'Benutzer anlegen' }).click();
	const user = page.getByRole('dialog', { name: 'Neuer Benutzer' });
	await user.getByLabel('Name', { exact: true }).fill(TARA.name);
	await user.getByLabel('Benutzername').fill(TARA.username);
	await user.getByLabel('Passwort', { exact: true }).fill(TARA.password);
	await user.getByLabel('Passwort wiederholen').fill(TARA.password);
	await user.getByRole('button', { name: 'Anlegen' }).click();
	await expect(user).toBeHidden();

	await page.goto('/konten');
	await page.getByRole('link', { name: new RegExp(SAVINGS) }).click();
	await openTab(page, 'Bearbeiten');
	await page.getByLabel(TARA.name).selectOption('edit');
	await page.getByRole('button', { name: 'Zugriffe sichern' }).click();
	await expect(page.getByRole('status')).toHaveText('Zugriffe gesichert.');
});

test('a monthly transfer with a category counts as expense and as income', async ({ page }) => {
	await login(page, ADMIN);
	await page.goto('/dauerposten?konto=alle');
	await page.getByRole('button', { name: 'Dauerposten anlegen' }).click();
	const sheet = page.getByRole('dialog', { name: 'Neuer Dauerposten' });
	await sheet.getByText('Umbuchung', { exact: true }).click();
	await sheet.getByLabel('Bezeichnung', { exact: true }).fill(ITEM);
	await sheet.getByLabel('Betrag in €').fill('250');
	await sheet.getByLabel('Von Konto').selectOption({ label: GIRO });
	await sheet.getByLabel('Auf Konto').selectOption({ label: SAVINGS });
	await sheet.getByLabel('Kategorie').selectOption({ label: `${CATEGORY} (allgemein)` });
	await sheet.getByLabel('Erste Fälligkeit').fill(start);
	await sheet.getByRole('button', { name: 'Anlegen' }).click();
	await expect(sheet).toBeHidden();

	// "Umbuchungen mitzählen" is off by default: a transfer is no expense and no income.
	await page.goto('/dauerposten');
	await expect(page.getByRole('link', { name: `${GIRO}: 1 Dauerposten` })).not.toContainText(
		'Ausgaben'
	);
	const giroId = await accountId(page, GIRO);
	await page.goto(`/dauerposten?konto=${giroId}&ansicht=kategorien`);
	const notCounted = page
		.getByRole('region', { name: 'Ausgaben nach Kategorie' })
		.locator('[data-category-tile="expense:transfer"]');
	await expect(notCounted).toContainText(/250,00\s€/);
	await expect(notCounted).toContainText('zählt nicht mit');
	await expect(page.locator(`[data-category-tile="expense:${CATEGORY}"]`)).toHaveCount(0);
	await expect(await inOut(page, giroId)).toContainText('keine Buchungen');
	await page.goto(`/auswertungen?ansicht=kategorien&konto=alle&zeitraum=${month}`);
	await expect(page.getByRole('listitem', { name: CATEGORY })).toHaveCount(0);

	// Switched on (remembered): the transfer counts on both sides.
	const toggle = page.getByRole('switch', { name: /^Umbuchungen mitzählen/ });
	await expect(toggle).not.toBeChecked();
	await Promise.all([page.waitForResponse('**/api/umbuchungen'), toggle.click()]);
	await expect(page.getByRole('listitem', { name: CATEGORY })).toContainText(/250,00\s€/);
	await page.reload();
	await expect(toggle).toBeChecked();

	// The account cards and the tiles: an expense of the giro account, income of the savings one.
	await page.goto('/dauerposten');
	await expect(page.getByRole('link', { name: `${GIRO}: 1 Dauerposten` })).toContainText(
		/Ausgaben\s*−250,00\s€/
	);
	await expect(page.getByRole('link', { name: `${SAVINGS}: 1 Dauerposten` })).toContainText(
		/Einnahmen\s*\+250,00\s€/
	);
	await page.goto('/dauerposten?konto=alle&ansicht=kategorien');
	await expect(
		page
			.getByRole('region', { name: 'Ausgaben nach Kategorie' })
			.locator(`[data-category-tile="expense:${CATEGORY}"]`)
	).toContainText(/250,00\s€/);
	await expect(
		page
			.getByRole('region', { name: 'Einnahmen nach Kategorie' })
			.locator(`[data-category-tile="income:${CATEGORY}"]`)
	).toContainText(/250,00\s€/);

	// The provisional bookings of both sides carry the category.
	await page.goto(`/buchungen?q=${ITEM}`);
	// (Not the chip of the search filter.)
	const rows = page.getByRole('main').getByRole('link', { name: new RegExp(`^${ITEM} `) });
	await expect(rows).toHaveCount(2);
	await expect(rows.filter({ hasText: GIRO })).toContainText(CATEGORY);
	await expect(rows.filter({ hasText: SAVINGS })).toContainText(CATEGORY);

	// Reports of one account: the giro account spent it, the savings account received it.
	const giro = await accountId(page, GIRO);
	const savings = await accountId(page, SAVINGS);
	await expect(await inOut(page, giro)).toContainText(/\+0,00\s€/);
	await expect(await inOut(page, giro)).toContainText(/−250,00\s€/);
	await expect(await inOut(page, savings)).toContainText(/\+250,00\s€/);
	await expect(await inOut(page, savings)).toContainText(/−0,00\s€/);

	// All accounts: both sides count, they do not cancel out.
	const all = await inOut(page, 'alle');
	await all.click();
	const drill = page.getByRole('dialog');
	await expect(drill.getByRole('region', { name: 'Einnahmen' })).toContainText(ITEM);
	await expect(drill.getByRole('region', { name: 'Ausgaben' })).toContainText(ITEM);

	// Expenses by category: the transfer counts where it leaves; arriving it is no refund.
	await page.goto(`/auswertungen?ansicht=kategorien&konto=alle&zeitraum=${month}`);
	await expect(page.getByRole('listitem', { name: CATEGORY })).toContainText(/250,00\s€/);
	await page.goto(`/auswertungen?ansicht=kategorien&konto=${savings}&zeitraum=${month}`);
	await expect(page.getByRole('listitem', { name: CATEGORY })).toHaveCount(0);

	// Back to the default for the other tests.
	await Promise.all([page.waitForResponse('**/api/umbuchungen'), toggle.click()]);
	await expect(toggle).not.toBeChecked();
});

/** The bookings in the tab "Buchungen" of the item page that is open. */
async function itemBookings(page: Page) {
	await openTab(page, 'Buchungen');
	return page
		.getByRole('region', { name: 'Buchungen', exact: true })
		.locator('[data-item-booking]');
}

test('the bookings of a transfer show both sides with the mark of the bank', async ({ page }) => {
	await login(page, ADMIN);
	await page.goto('/dauerposten?konto=alle');
	await page
		.getByRole('link', { name: new RegExp(ITEM) })
		.first()
		.click();
	const rows = await itemBookings(page);
	await expect(rows).toHaveCount(2);
	// One row: the paying side faces the receiving one.
	await expect(page.locator('[data-transfer-pair]')).toHaveCount(1);
	const out = page.locator('[data-item-booking="out"]');
	const into = page.locator('[data-item-booking="in"]');
	await expect(out).toContainText(`Von ${GIRO}`);
	await expect(out).toContainText(/−250,00\s€/);
	await expect(into).toContainText(`Auf ${SAVINGS}`);
	await expect(into).toContainText(/\+250,00\s€/);
	// Provisional on both sides: not booked by the bank yet.
	await expect(out.locator('[data-bank="pending"]')).toBeVisible();
	await expect(into.locator('[data-bank="pending"]')).toBeVisible();
});

test('an expense paid by hand that becomes a transfer gets its receiving side', async ({
	page
}) => {
	await login(page, ADMIN);
	await createAccount(page, HOUSE, false);
	// The money arrived there already – entered by hand.
	await page.goto('/buchungen');
	await page.getByRole('button', { name: 'Buchung erfassen' }).click();
	const income = page.getByRole('dialog', { name: 'Neue Buchung' });
	await income.getByText('Einnahme', { exact: true }).click();
	await income.getByLabel('Betrag in €').fill('40');
	await income.getByLabel('Konto').selectOption({ label: HOUSE });
	await income.getByLabel('Empfänger/Zahler (optional)').fill('Eingang vom Giro');
	await income.getByRole('button', { name: 'Buchen' }).click();
	await expect(income).toBeHidden();

	await page.goto('/buchungen');
	await page.getByRole('button', { name: 'Buchung erfassen' }).click();
	const sheet = page.getByRole('dialog', { name: 'Neue Buchung' });
	await sheet.getByLabel('Betrag in €').fill('40');
	await sheet.getByLabel('Konto').selectOption({ label: GIRO });
	await sheet.getByLabel('Empfänger/Zahler (optional)').fill(CONVERTED);
	await sheet.getByRole('button', { name: 'Buchen' }).click();
	await expect(sheet).toBeHidden();

	await page.goto(`/buchungen?q=${CONVERTED}`);
	await page
		.getByRole('main')
		.getByRole('link', { name: new RegExp(`${CONVERTED}.*40,00`) })
		.click();
	await openTab(page, 'Aktionen');
	await page.getByRole('button', { name: 'Dauerposten daraus machen' }).click();
	const form = page.getByRole('dialog', { name: 'Neuer Dauerposten' });
	await form.getByRole('button', { name: 'Anlegen' }).click();
	await expect(page.getByRole('heading', { level: 1, name: CONVERTED })).toBeVisible();
	await expect(await itemBookings(page)).toHaveCount(1);

	// The paid expense becomes a transfer: the payment that arrived is its receiving side – side
	// by side with the paying one, nothing booked twice.
	await openTab(page, 'Bearbeiten');
	const edit = page.getByRole('main');
	await edit.getByText('Umbuchung', { exact: true }).click();
	await edit.getByLabel('Von Konto').selectOption({ label: GIRO });
	await edit.getByLabel('Auf Konto').selectOption({ label: HOUSE });
	await edit.getByRole('button', { name: 'Sichern', exact: true }).click();
	await expect(page.getByText('Änderungen gesichert.')).toBeVisible();
	await expect(await itemBookings(page)).toHaveCount(2);
	const pairs = page.locator('[data-transfer-pair]');
	await expect(pairs).toHaveCount(1);
	await expect(pairs.locator('[data-item-booking="out"]')).toContainText(/−40,00\s€/);
	const into = pairs.locator('[data-item-booking="in"]');
	await expect(into).toContainText(`Auf ${HOUSE}`);
	await expect(into).toContainText(/\+40,00\s€/);
	await expect(into).not.toContainText('vorläufig');
	await expect(page.locator('[data-item-booking-missing]')).toHaveCount(0);
	await page.goto(`/buchungen?q=${encodeURIComponent('Eingang vom Giro')}`);
	const arrived = page
		.getByRole('main')
		.getByRole('link', { name: /40,00/ })
		.filter({ hasText: HOUSE });
	await expect(arrived).toHaveCount(1);
	// Both sides of a transfer carry the symbol at the logo.
	await expect(arrived.locator('[data-transfer-badge]')).toBeVisible();
	await page.goto(`/buchungen?q=${CONVERTED}`);
	await expect(
		page
			.getByRole('main')
			.getByRole('link', { name: new RegExp(`${CONVERTED}.*40,00`) })
			.locator('[data-transfer-badge]')
	).toBeVisible();
});

test.describe('on the desktop', () => {
	test.use({ viewport: { width: 1440, height: 900 }, isMobile: false, hasTouch: false });

	test('a booking shows its details on hover, the symbols say what they mean', async ({ page }) => {
		await login(page, ADMIN);
		await page.goto(`/buchungen?q=${CONVERTED}`);
		const row = page
			.getByRole('main')
			.getByRole('link', { name: new RegExp(`${CONVERTED}.*40,00`) });
		await row.hover();
		const card = page.locator('[data-hover="card"]');
		await expect(card).toBeVisible();
		await expect(card).toContainText(CONVERTED);
		await expect(card).toContainText(`auf ${HOUSE}`);
		await expect(card).toContainText(GIRO);
		await expect(card).toContainText('Klicken zum Bearbeiten');

		// The symbol at the logo: a tip instead of the card.
		await row.locator('[data-transfer-badge]').hover();
		const tip = page.locator('[data-hover="tip"]');
		await expect(tip).toBeVisible();
		await expect(tip).toHaveText(`Umbuchung auf ${HOUSE}`);
		await expect(card).toBeHidden();

		// The dot of the category names it.
		await page.goto(`/buchungen?q=${encodeURIComponent(ITEM)}`);
		const dots = page.getByRole('main').locator('[data-category-dots]').first();
		await dots.hover();
		await expect(tip).toHaveText(`Kategorie: ${CATEGORY}`);
	});
});

test('a user who may edit only the target account edits the transfer', async ({ page }) => {
	await login(page, TARA);
	await page.goto('/dauerposten?konto=alle');
	// Tara cannot see the giro account, only her side of the transfer.
	await expect(group(page, GIRO)).toHaveCount(0);
	const row = group(page, SAVINGS).getByRole('link', { name: new RegExp(ITEM) });
	await expect(row).toContainText(`von ${GIRO}`);
	await expect(row).toContainText(/\+250,00\s€/);
	await row.click();

	// Both bookings are listed; the one on the giro account cannot be opened.
	await expect(await itemBookings(page)).toHaveCount(2);
	const out = page.locator('[data-item-booking="out"]');
	await expect(out).toContainText(`Von ${GIRO}`);
	await expect(page.locator('a[data-item-booking="out"]')).toHaveCount(0);
	await expect(page.locator('a[data-item-booking="in"]')).toHaveCount(1);

	await openTab(page, 'Bearbeiten');
	await page.getByLabel('Bezeichnung', { exact: true }).fill(`${ITEM} Tara`);
	await page.getByRole('button', { name: 'Sichern', exact: true }).click();
	await expect(page.getByRole('status')).toHaveText('Änderungen gesichert.');
	await expect(page.getByRole('heading', { level: 1, name: `${ITEM} Tara` })).toBeVisible();
	// Pausing and archiving are hers as well.
	await expect(page.getByRole('button', { name: 'Archivieren' })).toBeVisible();
});

test('Geplante Zahlungen plans a one-time transfer, shown on both accounts', async ({ page }) => {
	await login(page, ADMIN);
	await page.goto('/geplant');
	await page.getByRole('button', { name: 'Zahlung planen' }).click();
	const sheet = page.getByRole('dialog', { name: 'Zahlung planen' });
	await sheet.getByText('Umbuchung', { exact: true }).click();
	await sheet.getByLabel('Bezeichnung', { exact: true }).fill(ONCE);
	await sheet.getByLabel('Betrag in €').fill('80');
	await sheet.getByLabel('Datum').fill(addDays(today, 20));
	await sheet.getByLabel('Von Konto').selectOption({ label: GIRO });
	await sheet.getByLabel('Auf Konto').selectOption({ label: SAVINGS });
	await sheet.getByRole('button', { name: 'Planen' }).click();
	await expect(sheet).toBeHidden();
	await expect(page.getByRole('status')).toContainText(`„${ONCE}“ ist geplant.`);

	const upcoming = page.getByRole('region', { name: 'Anstehend' });
	const rows = upcoming.getByRole('link', { name: new RegExp(ONCE) });
	await expect(rows).toHaveCount(2);
	await expect(rows.filter({ hasText: `auf ${SAVINGS}` })).toContainText(/−80,00\s€/);
	await expect(rows.filter({ hasText: `von ${GIRO}` })).toContainText(/\+80,00\s€/);

	// The item is a one-time transfer that can be edited like any other.
	await rows.first().click();
	await expect(page.getByText(`${GIRO} → ${SAVINGS}`)).toBeVisible();
	await openTab(page, 'Bearbeiten');
	await expect(page.getByLabel('Intervall')).toHaveValue('once');

	// Tara sees it on her account, as income.
	await login(page, TARA);
	await page.goto('/geplant');
	await expect(
		page.getByRole('region', { name: 'Anstehend' }).getByRole('link', { name: new RegExp(ONCE) })
	).toContainText(/\+80,00\s€/);
});

test('a transfer booked by hand becomes a transfer item with both sides as first payment', async ({
	page
}) => {
	await login(page, ADMIN);
	await page.goto('/buchungen');
	await page.getByRole('button', { name: 'Buchung erfassen' }).click();
	const sheet = page.getByRole('dialog', { name: 'Neue Buchung' });
	await sheet.getByLabel('Betrag in €').fill('75');
	await sheet.getByLabel('Konto').selectOption({ label: GIRO });
	await sheet.getByLabel('Empfänger/Zahler (optional)').fill(PLAN);
	await sheet.getByLabel('Umbuchung auf/von').selectOption({ label: SAVINGS });
	await sheet.getByRole('button', { name: 'Buchen' }).click();
	await expect(sheet).toBeHidden();

	// From the receiving side (the app's counter booking, without payee): the item still runs
	// from the giro to the savings account.
	const savingsId = await accountId(page, SAVINGS);
	await page.goto(`/buchungen?konto=${savingsId}`);
	await page.getByRole('main').getByRole('link', { name: /75,00/ }).click();
	await openTab(page, 'Aktionen');
	await page.getByRole('button', { name: 'Dauerposten daraus machen' }).click();
	const form = page.getByRole('dialog', { name: 'Neuer Dauerposten' });
	await expect(form.getByLabel('Von Konto').locator('option:checked')).toHaveText(GIRO);
	await expect(form.getByLabel('Auf Konto').locator('option:checked')).toHaveText(SAVINGS);
	await form.getByRole('button', { name: 'Anlegen' }).click();
	await expect(page.getByRole('heading', { level: 1, name: PLAN })).toBeVisible();

	// Both bookings are its first payment: one pair, nothing provisional, nothing missing.
	await expect(await itemBookings(page)).toHaveCount(2);
	const pair = page.locator('[data-transfer-pair]');
	await expect(pair).toHaveCount(1);
	await expect(pair.locator('[data-item-booking="out"]')).toContainText(`Von ${GIRO}`);
	await expect(pair.locator('[data-item-booking="in"]')).toContainText(`Auf ${SAVINGS}`);
	await expect(pair).not.toContainText('vorläufig');
	await expect(page.locator('[data-item-booking-missing]')).toHaveCount(0);
});

test('cleanup: the accounts are archived', async ({ page }) => {
	await login(page, ADMIN);
	for (const name of [GIRO, SAVINGS, HOUSE]) {
		await page.goto('/konten');
		await page.getByRole('link', { name: new RegExp(name) }).click();
		await openTab(page, 'Bearbeiten');
		await page.getByRole('button', { name: 'Archivieren' }).click();
		await expect(page.getByRole('status')).toContainText('Konto archiviert');
	}
});
