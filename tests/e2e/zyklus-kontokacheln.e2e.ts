import { expect, test, type Page } from '@playwright/test';
import { todayBerlin } from '../../src/lib/dates';
import { addDays } from '../../src/lib/recurring';
import { accountChip } from './account-chips';

// Account filters as chips: several accounts at once in the booking list, one in other lists.
test.describe.configure({ mode: 'serial' });

const ADMIN = { username: 'erika', password: 'sehr-geheim-123' };
const FIRST = 'Kachelkonto Eins';
const SECOND = 'Kachelkonto Zwei';
const today = todayBerlin();

async function login(page: Page) {
	await page.context().clearCookies();
	await page.goto('/login');
	await page.getByLabel('Benutzername').fill(ADMIN.username);
	await page.getByLabel('Passwort', { exact: true }).fill(ADMIN.password);
	await page.getByRole('button', { name: 'Anmelden' }).click();
	await expect(page).toHaveURL('/');
}

async function createAccount(page: Page, name: string) {
	await page.goto('/konten');
	await page.getByRole('button', { name: 'Konto anlegen' }).click();
	const sheet = page.getByRole('dialog', { name: 'Neues Konto' });
	await sheet.getByLabel('Name').fill(name);
	await sheet.getByLabel('Betrag in €').fill('500');
	await sheet.getByLabel('Stand am').fill(addDays(today, -10));
	await sheet.getByRole('button', { name: 'Anlegen' }).click();
	await expect(sheet).toBeHidden();
}

async function book(page: Page, account: string, payee: string) {
	await page.goto('/buchungen');
	await page.getByRole('button', { name: 'Buchung erfassen' }).click();
	const sheet = page.getByRole('dialog', { name: 'Neue Buchung' });
	await sheet.getByLabel('Betrag in €').fill('12');
	await sheet.getByLabel('Konto').selectOption({ label: account });
	await sheet.getByLabel('Empfänger/Zahler (optional)').fill(payee);
	await sheet.getByRole('button', { name: 'Buchen' }).click();
	await expect(sheet).toBeHidden();
}

/** Clicks a chip once the page is interactive (a tap before that does not navigate). */
async function tap(page: Page, name: string, url: RegExp) {
	await expect(async () => {
		await (
			name === 'Alle Konten'
				? page.locator('[data-account-chips="konto"]').getByRole('button', { name })
				: accountChip(page, name)
		).click();
		await expect(page).toHaveURL(url, { timeout: 2000 });
	}).toPass();
}

test('setup: two accounts with a booking each', async ({ page }) => {
	await login(page);
	await createAccount(page, FIRST);
	await createAccount(page, SECOND);
	await book(page, FIRST, 'Kachelladen Eins');
	await book(page, SECOND, 'Kachelladen Zwei');
});

test('the booking list filters by several accounts, switched on and off', async ({ page }) => {
	await login(page);
	await page.goto('/buchungen?q=Kachelladen');
	const rows = page.getByRole('main').getByRole('link', { name: /^Kachelladen/ });
	await expect(rows).toHaveCount(2);
	const all = page
		.locator('[data-account-chips="konto"]')
		.getByRole('button', { name: 'Alle Konten' });
	await expect(all).toHaveAttribute('aria-pressed', 'true');

	await tap(page, FIRST, /konto=/);
	await expect(rows).toHaveCount(1);
	await expect(rows).toContainText('Kachelladen Eins');
	await expect(accountChip(page, FIRST).getByRole('checkbox')).toBeChecked();
	await expect(all).toHaveAttribute('aria-pressed', 'false');
	// The search stays.
	expect(new URL(page.url()).searchParams.get('q')).toBe('Kachelladen');

	await tap(page, SECOND, /konto=.*konto=/);
	await expect(rows).toHaveCount(2);
	expect(new URL(page.url()).searchParams.getAll('konto')).toHaveLength(2);

	// Off again: only the second account is left.
	await tap(page, FIRST, /^(?!.*konto=.*konto=)/);
	await expect(rows).toHaveCount(1);
	await expect(rows).toContainText('Kachelladen Zwei');

	await tap(page, 'Alle Konten', /^(?!.*konto=)/);
	await expect(rows).toHaveCount(2);
});

test('the reports take several accounts; the giro accounts are the default', async ({ page }) => {
	await login(page);
	await page.goto('/auswertungen?ansicht=einaus');
	const chips = page.locator('[data-account-chips="konto"]');
	await expect(chips.getByRole('button', { name: /^Girokonten/ })).toHaveAttribute(
		'aria-pressed',
		'true'
	);
	await tap(page, FIRST, /konto=/);
	await tap(page, SECOND, /konto=.*konto=/);
	await expect(accountChip(page, FIRST).getByRole('checkbox')).toBeChecked();
	await expect(accountChip(page, SECOND).getByRole('checkbox')).toBeChecked();
	// Another view keeps the choice.
	await page
		.getByRole('navigation', { name: 'Ansicht' })
		.getByRole('link', { name: 'Kategorien' })
		.click();
	await expect(page).toHaveURL(/ansicht=kategorien/);
	expect(new URL(page.url()).searchParams.getAll('konto')).toHaveLength(2);
});

test('the chosen year stays when switching report views', async ({ page }) => {
	await login(page);
	const year = Number(today.slice(0, 4));
	const views = page.getByRole('navigation', { name: 'Ansicht' });
	await page.goto('/auswertungen?ansicht=vergleich');
	await page.getByRole('link', { name: 'Vorjahr' }).first().click();
	await expect(page).toHaveURL(new RegExp(`jahr=${year - 1}`));
	await views.getByRole('link', { name: 'Kalender' }).click();
	await expect(page).toHaveURL(/ansicht=kalender/);
	await expect(page.getByRole('list', { name: `Monate ${year - 1}` })).toBeVisible();
	await views.getByRole('link', { name: 'Kategorien' }).click();
	await expect(page).toHaveURL(/ansicht=kategorien/);
	await expect(
		page
			.getByRole('navigation', { name: 'Zeitraum' })
			.getByRole('link', { name: `Jahr ${year - 1}` })
	).toHaveAttribute('aria-current', 'page');
	// And back: the comparison shows the same year.
	await views.getByRole('link', { name: 'Vergleich' }).click();
	await expect(page).toHaveURL(new RegExp(`jahr=${year - 1}`));
});

test('cleanup: the accounts are archived', async ({ page }) => {
	await login(page);
	for (const name of [FIRST, SECOND]) {
		await page.goto('/konten');
		await page.getByRole('link', { name: new RegExp(name) }).click();
		await page.getByRole('tab', { name: 'Bearbeiten' }).click();
		await page.getByRole('button', { name: 'Archivieren' }).click();
		await expect(page.getByRole('status')).toContainText('Konto archiviert');
	}
});
