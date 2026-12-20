import { expect, test, type Page } from '@playwright/test';
import { openTab } from './reiter';
import { todayBerlin } from '../../src/lib/dates';
import { addDays } from '../../src/lib/recurring';

// Choosing a category, an account and a recurring item in a sheet instead of a plain list.
test.describe.configure({ mode: 'serial' });

const ADMIN = { username: 'erika', password: 'sehr-geheim-123' };
const ACCOUNT = 'Wahlkonto';
const ITEM = 'Wahlfunk';
const PAYEE = 'Funkhaus Wahl';
const today = todayBerlin();

async function login(page: Page) {
	await page.context().clearCookies();
	await page.goto('/login');
	await page.getByLabel('Benutzername').fill(ADMIN.username);
	await page.getByLabel('Passwort', { exact: true }).fill(ADMIN.password);
	await page.getByRole('button', { name: 'Anmelden' }).click();
	await expect(page).toHaveURL('/');
}

test('account and category are chosen in a sheet', async ({ page }) => {
	await login(page);
	await page.goto('/konten');
	await page.getByRole('button', { name: 'Konto anlegen' }).click();
	const account = page.getByRole('dialog', { name: 'Neues Konto' });
	await account.getByLabel('Name').fill(ACCOUNT);
	await account.getByLabel('Betrag in €').fill('800');
	await account.getByLabel('Stand am').fill(addDays(today, -10));
	await account.getByRole('button', { name: 'Anlegen' }).click();
	await expect(account).toBeHidden();

	await page.goto('/dauerposten?konto=alle');
	await page.getByRole('button', { name: 'Dauerposten anlegen' }).click();
	const sheet = page.getByRole('dialog', { name: 'Neuer Dauerposten' });
	await sheet.getByLabel('Bezeichnung', { exact: true }).fill(ITEM);
	await sheet.getByLabel('Betrag in €').fill('12,34');

	// The account: a list with the accounts and their type.
	await sheet.locator('[data-picker="accountId"]').click();
	const accounts = page.getByRole('dialog', { name: 'Konto' });
	await expect(accounts).toBeVisible();
	await accounts.getByRole('button', { name: new RegExp(`^${ACCOUNT}`) }).click();
	await expect(accounts).toBeHidden();
	await expect(sheet.locator('[data-picker="accountId"]')).toContainText(ACCOUNT);
	await expect(sheet.getByLabel('Konto')).toHaveValue(/.+/);

	// The category: grouped by main category, with a search.
	await sheet.locator('[data-picker="categoryId"]').click();
	const categories = page.getByRole('dialog', { name: 'Kategorie' });
	await expect(categories.getByRole('region', { name: 'Freizeit' })).toBeVisible();
	await categories.getByLabel('Liste durchsuchen').fill('stream');
	await expect(categories.getByRole('region', { name: 'Wohnen' })).toHaveCount(0);
	await categories.getByRole('button', { name: 'Abos und Streaming' }).click();
	await expect(categories).toBeHidden();
	await expect(sheet.locator('[data-picker="categoryId"]')).toContainText(
		'Freizeit › Abos und Streaming'
	);

	await sheet.getByLabel('Erste Fälligkeit').fill(addDays(today, 3));
	await sheet.getByRole('button', { name: 'Anlegen' }).click();
	await expect(sheet).toBeHidden();
	await page.goto('/dauerposten?konto=alle');
	await expect(page.getByRole('main').getByRole('link', { name: new RegExp(ITEM) })).toContainText(
		'Abos und Streaming'
	);
});

test('a booking is assigned to its recurring item from a list that suggests it', async ({
	page
}) => {
	await login(page);
	await page.goto('/buchungen');
	await page.getByRole('button', { name: 'Buchung erfassen' }).click();
	const sheet = page.getByRole('dialog', { name: 'Neue Buchung' });
	await sheet.getByLabel('Betrag in €').fill('12,34');
	await sheet.getByLabel('Konto').selectOption({ label: ACCOUNT });
	await sheet.getByLabel('Empfänger/Zahler (optional)').fill(PAYEE);
	await sheet.getByRole('button', { name: 'Buchen' }).click();
	await expect(sheet).toBeHidden();

	await page
		.getByRole('main')
		.getByRole('link', { name: new RegExp(PAYEE) })
		.first()
		.click();
	await openTab(page, 'Aktionen');
	await page.getByRole('button', { name: 'Dauerposten zuordnen' }).click();
	const assign = page.getByRole('dialog', { name: 'Dauerposten zuordnen' });
	// Same amount: chosen already, with the reason and the amount.
	const option = assign.locator('[data-assign-option]').filter({ hasText: ITEM });
	await expect(option).toContainText('gleicher Betrag');
	await expect(option).toContainText(/12,34\s€/);
	await expect(assign.getByRole('radio', { name: ITEM })).toBeChecked();
	await assign.getByRole('button', { name: 'Zuordnen' }).click();
	await expect(assign).toBeHidden();
	await expect(page.getByRole('status')).toContainText(`Dem Dauerposten „${ITEM}“ zugeordnet.`);
});

test('cleanup: the account is archived', async ({ page }) => {
	await login(page);
	await page.goto('/konten');
	await page.getByRole('link', { name: new RegExp(ACCOUNT) }).click();
	await page.getByRole('tab', { name: 'Bearbeiten' }).click();
	await page.getByRole('button', { name: 'Archivieren' }).click();
	await expect(page.getByRole('status')).toContainText('Konto archiviert');
});
