import { expect, test, type Page } from '@playwright/test';

// "Buchungen umziehen": everything of one category moves into a new or an existing one.
test.describe.configure({ mode: 'serial' });

const ADMIN = { username: 'erika', password: 'sehr-geheim-123' };
const ACCOUNT = 'Umzugskonto';
const PAYEE = 'Spedition Umzug';

async function login(page: Page) {
	await page.context().clearCookies();
	await page.goto('/login');
	await page.getByLabel('Benutzername').fill(ADMIN.username);
	await page.getByLabel('Passwort', { exact: true }).fill(ADMIN.password);
	await page.getByRole('button', { name: 'Anmelden' }).click();
	await expect(page).toHaveURL('/');
}

async function book(page: Page, amount: string, category: string) {
	await page.goto('/buchungen');
	await page.getByRole('button', { name: 'Buchung erfassen' }).click();
	const sheet = page.getByRole('dialog', { name: 'Neue Buchung' });
	await sheet.getByLabel('Betrag in €').fill(amount);
	await sheet.getByLabel('Konto').selectOption({ label: ACCOUNT });
	await sheet.getByLabel('Kategorie', { exact: true }).selectOption({ label: category });
	await sheet.getByLabel('Empfänger/Zahler (optional)').fill(PAYEE);
	await sheet.getByRole('button', { name: 'Buchen' }).click();
	await expect(sheet).toBeHidden();
}

const group = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
const moveSheet = (page: Page) => page.getByRole('dialog', { name: 'Buchungen umziehen' });

async function openMove(page: Page, main: string, name: string) {
	await page.goto('/kategorien');
	await group(page, main).getByRole('button', { name, exact: true }).click();
	await page
		.getByRole('dialog', { name: 'Kategorie', exact: true })
		.getByRole('button', {
			name: 'Buchungen umziehen'
		})
		.click();
	await expect(moveSheet(page)).toBeVisible();
}

test('all bookings of a category move into a new one, then into an existing one', async ({
	page
}) => {
	await login(page);
	await page.goto('/konten');
	await page.getByRole('button', { name: 'Konto anlegen' }).click();
	const create = page.getByRole('dialog', { name: 'Neues Konto' });
	await create.getByLabel('Name').fill(ACCOUNT);
	await create.getByLabel('Betrag in €').fill('900');
	await create.getByRole('button', { name: 'Anlegen' }).click();
	await expect(create).toBeHidden();

	// A subcategory of its own with two bookings.
	await page.goto('/kategorien');
	await group(page, 'Haushalt').getByRole('button', { name: 'Unterkategorie' }).click();
	const newSheet = page.getByRole('dialog', { name: 'Neue Kategorie' });
	await newSheet.getByLabel('Name').fill('Umzugskartons');
	await newSheet.getByRole('button', { name: 'Anlegen' }).click();
	await expect(newSheet).toBeHidden();
	await book(page, '40', 'Umzugskartons');
	await book(page, '25', 'Umzugskartons');

	// The list counts the bookings of each category; the name alone stays the button's name.
	await page.goto('/kategorien');
	const kartons = group(page, 'Haushalt').getByRole('button', {
		name: 'Umzugskartons',
		exact: true
	});
	await expect(kartons.locator('[data-booking-count]')).toHaveText('2');
	await expect(kartons).toHaveAccessibleDescription('2 Buchungen');
	await expect(group(page, 'Haushalt').locator('[data-booking-total]')).toContainText(
		/Unterkategorien · zusammen \d+ Buchungen/
	);
	await expect(page.locator('[data-counts-footer]')).toContainText(
		'Anzahl der Buchungen auf allen Konten'
	);

	// Into a new main category; the old one is deleted on the way.
	await openMove(page, 'Haushalt', 'Umzugskartons');
	await expect(moveSheet(page).locator('[data-move-usage]')).toContainText(
		'Aus „Umzugskartons“ ziehen 2 Buchungen in die gewählte Kategorie um.'
	);
	await expect(moveSheet(page).getByLabel('Nach', { exact: true })).toHaveValue('neu');
	await moveSheet(page).getByLabel('Name').fill('Umzug');
	await moveSheet(page).getByLabel('Hauptkategorie').selectOption({ label: 'Keine' });
	await moveSheet(page).getByText('„Umzugskartons“ danach löschen').click();
	await moveSheet(page).getByRole('button', { name: 'Umziehen' }).click();
	await expect(moveSheet(page)).toBeHidden();
	await expect(page.getByRole('status')).toHaveText(
		'2 Buchungen von „Umzugskartons“ nach „Umzug“ umgezogen. „Umzugskartons“ wurde gelöscht.'
	);
	await expect(group(page, 'Umzug')).toBeVisible();
	await expect(
		group(page, 'Umzug')
			.getByRole('button', { name: 'Umzug', exact: true })
			.locator('[data-booking-count]')
	).toHaveText('2');
	await expect(group(page, 'Haushalt').getByRole('button', { name: 'Umzugskartons' })).toHaveCount(
		0
	);

	await page.goto(`/buchungen?q=${encodeURIComponent(PAYEE)}`);
	await expect(page.getByRole('link', { name: new RegExp(`${PAYEE}.*Umzug`) })).toHaveCount(2);

	// A name that exists already is refused, the sheet stays open.
	await openMove(page, 'Umzug', 'Umzug');
	await moveSheet(page).getByLabel('Name').fill('einrichtung');
	await moveSheet(page).getByLabel('Hauptkategorie').selectOption({ label: 'Haushalt' });
	await moveSheet(page).getByRole('button', { name: 'Umziehen' }).click();
	await expect(moveSheet(page).getByText('Diese Unterkategorie gibt es hier schon.')).toBeVisible();

	// Into an existing category; the source stays (empty).
	await moveSheet(page)
		.getByLabel('Nach', { exact: true })
		.selectOption({ label: 'Haushalt › Einrichtung' });
	await expect(moveSheet(page).getByLabel('Name')).toHaveCount(0);
	await moveSheet(page).getByRole('button', { name: 'Umziehen' }).click();
	await expect(moveSheet(page)).toBeHidden();
	await expect(page.getByRole('status')).toHaveText(
		'2 Buchungen von „Umzug“ nach „Einrichtung“ umgezogen.'
	);
	await page.goto(`/buchungen?q=${encodeURIComponent(PAYEE)}`);
	await expect(page.getByRole('link', { name: new RegExp(`${PAYEE}.*Einrichtung`) })).toHaveCount(
		2
	);

	await page.goto('/kategorien');
	await expect(
		group(page, 'Umzug')
			.getByRole('button', { name: 'Umzug', exact: true })
			.locator('[data-booking-count]')
	).toHaveText('0');
	await openMove(page, 'Umzug', 'Umzug');
	await expect(moveSheet(page).locator('[data-move-usage]')).toHaveText(
		'„Umzug“ ist noch nirgends zugeordnet.'
	);
});
