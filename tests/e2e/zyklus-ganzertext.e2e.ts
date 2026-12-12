import { expect, test, type Page } from '@playwright/test';
import { openTab } from './reiter';
import { todayBerlin } from '../../src/lib/dates';

// "Ganzer Text": a tap on a cut-off value that is not a link shows it in full.
test.describe.configure({ mode: 'serial' });

const ADMIN = { username: 'erika', password: 'sehr-geheim-123' };
// 55 characters: cut off in the value of a row at the iPhone width.
const NAME = 'Gemeinschaftskonto Ferienwohnung Ostseebad Kühlungsborn';
const today = todayBerlin();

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
	await page.getByRole('link', { name: new RegExp(NAME) }).click();
	await expect(page.getByRole('heading', { level: 1, name: NAME })).toBeVisible();
}

test('a tap on a cut-off value shows the whole text', async ({ page }) => {
	await login(page);
	await page.goto('/konten');
	await page.getByRole('button', { name: 'Konto anlegen' }).click();
	const sheet = page.getByRole('dialog', { name: 'Neues Konto' });
	await sheet.getByLabel('Name').fill(NAME);
	await sheet.getByLabel('Betrag in €').fill('500');
	await sheet.getByLabel('Stand am').fill(today);
	await sheet.getByRole('button', { name: 'Anlegen' }).click();
	await expect(sheet).toBeHidden();

	// An adjustment: its page shows the account as a plain value, not as a link.
	await openAccount(page);
	const accountId = new URL(page.url()).pathname.split('/').at(-1);
	await page.getByRole('button', { name: 'Kontostand korrigieren' }).click();
	const adjust = page.getByRole('dialog', { name: 'Kontostand korrigieren' });
	await adjust.getByLabel('Tatsächlicher Stand in €').fill('450');
	await adjust.getByRole('button', { name: 'Korrigieren' }).click();
	await expect(adjust).toBeHidden();

	await page.goto(`/buchungen?konto=${accountId}`);
	await page
		.getByRole('link', { name: /Anpassung des Kontostands/ })
		.first()
		.click();
	const row = page
		.getByRole('main')
		.locator('li')
		.filter({ has: page.getByText('Konto', { exact: true }) });
	// Not the options of the (hidden) forms on the page.
	const value = row.getByText(NAME, { exact: true }).and(page.locator('span, div, p'));
	await expect(value).toBeVisible();
	expect(await value.evaluate((el) => el.scrollWidth > el.clientWidth + 1)).toBe(true);

	const popup = page.getByRole('dialog', { name: 'Ganzer Text' });
	await expect(popup).toBeHidden();
	// A value that fits opens nothing.
	await page
		.getByRole('main')
		.locator('li')
		.filter({ has: page.getByText('Datum', { exact: true }) })
		.getByText('Datum', { exact: true })
		.click();
	await expect(popup).toBeHidden();

	await value.click();
	await expect(popup).toBeVisible();
	await expect(popup).toHaveText(new RegExp(NAME));
	await page.keyboard.press('Escape');
	await expect(popup).toBeHidden();

	// "Fertig" closes it as well.
	await value.click();
	await popup.getByRole('button', { name: 'Fertig' }).click();
	await expect(popup).toBeHidden();
});

test('the account is put away', async ({ page }) => {
	// Other files count accounts and sums.
	await login(page);
	await openAccount(page);
	await openTab(page, 'Bearbeiten');
	await page.getByRole('button', { name: 'Archivieren' }).click();
	await expect(page.getByRole('status')).toContainText('Konto archiviert');
});
