import { expect, test, type Page } from '@playwright/test';
import { openTab } from './reiter';
import { setCountTransfers } from './transfer-toggle';
import { todayBerlin } from '../../src/lib/dates';
import { addDays } from '../../src/lib/recurring';

// An expense becomes a transfer between two accounts and back: one item, shown at both accounts
// (as expense where the money leaves, as income where it arrives), its provisional bookings move.
test.describe.configure({ mode: 'serial' });

const ADMIN = { username: 'erika', password: 'sehr-geheim-123' };
const FROM = 'Wandelgiro';
const TO = 'Wandelkasse';
const ITEM = 'Wandelrate';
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
	await sheet.getByLabel('Betrag in €').fill('1.000');
	await sheet.getByLabel('Stand am').fill(addDays(today, -40));
	await sheet.getByRole('button', { name: 'Anlegen' }).click();
	await expect(sheet).toBeHidden();
}

/** Provisional bookings of the item on an account. */
function bookingsOf(page: Page, account: string) {
	return page.goto(`/buchungen?q=${ITEM}`).then(() =>
		page
			.getByRole('main')
			.getByRole('link', { name: new RegExp(ITEM) })
			.filter({ hasText: account })
	);
}

async function editItem(page: Page) {
	await page.goto('/dauerposten?konto=alle');
	await page
		.getByRole('link', { name: new RegExp(`^${ITEM}`) })
		.first()
		.click();
	await openTab(page, 'Bearbeiten');
}

test('an expense becomes a transfer and back; the bookings follow', async ({ page }) => {
	await login(page);
	await createAccount(page, FROM);
	await createAccount(page, TO);

	// A monthly expense that is due already: it is booked provisionally.
	await page.goto('/dauerposten?konto=alle');
	await page.getByRole('button', { name: 'Dauerposten anlegen' }).click();
	const create = page.getByRole('dialog', { name: 'Neuer Dauerposten' });
	await create.getByLabel('Bezeichnung', { exact: true }).fill(ITEM);
	await create.getByLabel('Betrag in €').fill('150');
	await create.getByLabel('Konto', { exact: true }).selectOption({ label: FROM });
	await create.getByLabel('Erste Fälligkeit').fill(addDays(today, -5));
	await create.getByRole('button', { name: 'Anlegen' }).click();
	await expect(create).toBeHidden();

	// Marked as transfer: from one account to the other.
	await editItem(page);
	const form = page.getByRole('main');
	await expect(form.locator('[data-kind-hint]')).toContainText('Umbuchung');
	await form.getByText('Umbuchung', { exact: true }).click();
	await form.getByLabel('Von Konto').selectOption({ label: FROM });
	await form.getByLabel('Auf Konto').selectOption({ label: TO });
	await form.getByRole('button', { name: 'Sichern' }).click();
	await expect(page.getByText('Änderungen gesichert.')).toBeVisible();

	// One item, at both accounts: an expense where the money leaves, income where it arrives
	// (with "Umbuchungen mitzählen"; switched off again at the end).
	await setCountTransfers(page, true);
	await page.goto('/dauerposten');
	const from = page.getByRole('link', { name: `${FROM}: 1 Dauerposten` });
	const to = page.getByRole('link', { name: `${TO}: 1 Dauerposten` });
	await expect(from).toContainText(/Ausgaben\s*−150,00\s€/);
	await expect(from).toContainText('davon Umbuchungen');
	await expect(to).toContainText(/Einnahmen\s*\+150,00\s€/);
	await expect(to.locator('[data-net]')).toHaveText(/\+150,00\s€/);
	await to.click();
	// The account opens with its categories: the transfer has a tile of its own.
	await expect(
		page.getByRole('region', { name: 'Einnahmen nach Kategorie' }).locator('[data-category-tile]')
	).toContainText(/Umbuchungen\s*150,00\s€/);
	await page.getByRole('group', { name: 'Ansicht' }).getByRole('button', { name: 'Liste' }).click();
	await expect(page.getByRole('region', { name: TO })).toContainText(ITEM);

	// The provisional booking is there on both sides now.
	await expect(await bookingsOf(page, FROM)).toHaveCount(1);
	await expect(await bookingsOf(page, TO)).toHaveCount(1);
	await expect((await bookingsOf(page, TO)).first()).toContainText(/\+150,00\s€/);

	// And back to an expense: the receiving side goes away.
	await editItem(page);
	await form.getByText('Ausgabe', { exact: true }).click();
	await form.getByLabel('Konto', { exact: true }).selectOption({ label: FROM });
	await form.getByRole('button', { name: 'Sichern' }).click();
	await expect(page.getByText('Änderungen gesichert.')).toBeVisible();
	await expect(await bookingsOf(page, TO)).toHaveCount(0);
	await expect(await bookingsOf(page, FROM)).toHaveCount(1);

	await setCountTransfers(page, false);
	// Done: archived, so later tests do not see the accounts.
	for (const name of [FROM, TO]) {
		await page.goto('/konten');
		await page.getByRole('link', { name: new RegExp(name) }).click();
		await openTab(page, 'Bearbeiten');
		await page.getByRole('button', { name: 'Archivieren' }).click();
		await expect(page.getByRole('status')).toContainText('Konto archiviert');
	}
});
