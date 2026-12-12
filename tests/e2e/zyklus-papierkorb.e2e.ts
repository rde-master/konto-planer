import { expect, test, type Page } from '@playwright/test';
import { openTab } from './reiter';
import { todayBerlin } from '../../src/lib/dates';
import { addDays } from '../../src/lib/recurring';

// Trash: filter by type, restore and delete several at once. Creates and deletes its own data.
test.describe.configure({ mode: 'serial' });

const ADMIN = { username: 'erika', password: 'sehr-geheim-123' };
const ACCOUNT = 'Korbkonto';
const PAYEE = 'Korbmacherei Weide';
const TAGS = ['Korb Eins', 'Korb Zwei', 'Korb Drei'];

async function login(page: Page) {
	await page.context().clearCookies();
	await page.goto('/login');
	await page.getByLabel('Benutzername').fill(ADMIN.username);
	await page.getByLabel('Passwort', { exact: true }).fill(ADMIN.password);
	await page.getByRole('button', { name: 'Anmelden' }).click();
	await expect(page).toHaveURL('/');
}

async function createTag(page: Page, name: string) {
	await page.goto('/tags');
	await page.getByRole('button', { name: 'Tag anlegen' }).click();
	const sheet = page.getByRole('dialog', { name: 'Neuer Tag' });
	await sheet.getByLabel('Name').fill(name);
	await sheet.getByRole('button', { name: 'Anlegen' }).click();
	await expect(sheet).toBeHidden();
}

async function deleteTag(page: Page, name: string) {
	await page.goto('/tags');
	await page.getByRole('link', { name: new RegExp(name) }).click();
	await page.getByRole('button', { name: 'Tag löschen' }).click();
	await page
		.getByRole('dialog', { name: 'Tag löschen' })
		.getByRole('button', { name: 'Löschen' })
		.click();
	await expect(page).toHaveURL('/tags');
}

test('the trash filters by type', async ({ page }) => {
	await login(page);
	for (const name of TAGS) {
		await createTag(page, name);
		await deleteTag(page, name);
	}

	await page.goto('/konten');
	await page.getByRole('button', { name: 'Konto anlegen' }).click();
	const account = page.getByRole('dialog', { name: 'Neues Konto' });
	await account.getByLabel('Name').fill(ACCOUNT);
	await account.getByLabel('Betrag in €').fill('100');
	await account.getByLabel('Stand am').fill(addDays(todayBerlin(), -5));
	await account.getByRole('button', { name: 'Anlegen' }).click();
	await expect(account).toBeHidden();

	await page.goto('/buchungen');
	await page.getByRole('button', { name: 'Buchung erfassen' }).click();
	const sheet = page.getByRole('dialog', { name: 'Neue Buchung' });
	await sheet.getByLabel('Betrag in €').fill('12');
	await sheet.getByLabel('Konto').selectOption({ label: ACCOUNT });
	await sheet.getByLabel('Empfänger/Zahler (optional)').fill(PAYEE);
	await sheet.getByRole('button', { name: 'Buchen' }).click();
	await expect(sheet).toBeHidden();
	await page.getByRole('link', { name: new RegExp(PAYEE) }).click();
	await openTab(page, 'Aktionen');
	await page.getByRole('button', { name: 'Buchung löschen' }).click();
	await page
		.getByRole('dialog', { name: 'Buchung löschen' })
		.getByRole('button', { name: 'Löschen' })
		.click();
	await expect(page).toHaveURL('/buchungen');

	await page.goto('/papierkorb');
	const filter = page.getByRole('navigation', { name: 'Nach Art filtern' });
	await expect(filter.getByRole('link', { name: /^Alle/ })).toHaveAttribute('aria-current', 'true');
	await expect(filter.getByRole('link', { name: /^Tags/ })).toBeVisible();
	await expect(filter.getByRole('link', { name: /^Kategorien/ })).toHaveCount(0);
	await expect(page.getByRole('listitem', { name: new RegExp(PAYEE) })).toBeVisible();

	await filter.getByRole('link', { name: /^Tags/ }).click();
	await expect(page).toHaveURL(/\/papierkorb\?art=tag$/);
	await expect(filter.getByRole('link', { name: /^Tags/ })).toHaveAttribute('aria-current', 'true');
	await expect(page.getByRole('listitem', { name: new RegExp(PAYEE) })).toHaveCount(0);
	for (const name of TAGS) await expect(page.getByRole('listitem', { name })).toBeVisible();

	await filter.getByRole('link', { name: /^Buchungen/ }).click();
	await expect(page).toHaveURL(/art=buchung$/);
	await expect(page.getByRole('listitem', { name: new RegExp(PAYEE) })).toBeVisible();
	await expect(page.getByRole('listitem', { name: TAGS[0] })).toHaveCount(0);
});

test('several entries come back at once; a failure is named', async ({ page }) => {
	await login(page);
	// A new tag with the same name blocks restoring the third one.
	await createTag(page, TAGS[2]);

	await page.goto('/papierkorb?art=tag');
	await page.getByRole('button', { name: 'Auswählen', exact: true }).click();
	const bar = page.getByRole('group', { name: 'Auswahl' });
	await expect(bar).toContainText('Nichts ausgewählt');
	for (const name of TAGS) await page.getByRole('checkbox', { name: `${name} auswählen` }).check();
	await expect(bar).toContainText('3 Einträge ausgewählt');
	await bar.getByRole('button', { name: '3 wiederherstellen' }).click();

	await expect(page.getByRole('status')).toHaveText('2 Einträge wiederhergestellt.');
	await expect(page.getByRole('alert')).toContainText(
		`„${TAGS[2]}“: Es gibt inzwischen einen Eintrag mit demselben Namen.`
	);
	await expect(page).toHaveURL(/art=tag/);
	await expect(page.getByRole('listitem', { name: TAGS[0] })).toHaveCount(0);
	await expect(page.getByRole('listitem', { name: TAGS[2] })).toBeVisible();
	// Back to normal mode after the action.
	await expect(page.getByRole('button', { name: 'Auswählen', exact: true })).toBeVisible();

	await page.goto('/tags');
	await expect(page.getByRole('link', { name: new RegExp(TAGS[0]) })).toBeVisible();
	await expect(page.getByRole('link', { name: new RegExp(TAGS[1]) })).toBeVisible();

	await page.goto('/einstellungen/protokoll?bereich=tag');
	await expect(
		page.getByRole('button').filter({ hasText: 'Tag wiederhergestellt' }).first()
	).toBeVisible();
});

test('the admin deletes several entries for good', async ({ page }) => {
	await login(page);
	await page.goto('/papierkorb');
	await page.getByRole('button', { name: 'Auswählen', exact: true }).click();
	await page.getByRole('checkbox', { name: `${TAGS[2]} auswählen` }).check();
	await page.getByRole('checkbox', { name: new RegExp(`${PAYEE}.* auswählen`) }).check();
	const bar = page.getByRole('group', { name: 'Auswahl' });
	await bar.getByRole('button', { name: 'Endgültig löschen' }).click();
	const sheet = page.getByRole('dialog', { name: 'Auswahl endgültig löschen' });
	await expect(sheet).toContainText('2 Einträge werden endgültig gelöscht');
	await sheet.getByRole('button', { name: 'Endgültig löschen' }).click();

	await expect(page.getByRole('status')).toHaveText('2 Einträge endgültig gelöscht.');
	await expect(page.getByRole('listitem', { name: TAGS[2] })).toHaveCount(0);
	await expect(page.getByRole('listitem', { name: new RegExp(PAYEE) })).toHaveCount(0);
});
