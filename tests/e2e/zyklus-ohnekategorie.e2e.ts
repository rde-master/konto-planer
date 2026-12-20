import { expect, test, type Page } from '@playwright/test';
import { openTab } from './reiter';

// "Ohne Kategorie": bookings without category, assigned in the sheet (with similar ones),
// suggestions from earlier bookings and remembered choices, taken over for all at once.
test.describe.configure({ mode: 'serial' });

const ADMIN = { username: 'erika', password: 'sehr-geheim-123' };
const ACCOUNT = 'Ordnungskonto';
const BOOKS = 'Bücherstube Ordnung';
const CIRCUS = 'Zirkus Ordnung';
const KIOSK = 'Kiosk Ordnung';
const GARDEN = 'Hutmacher Ordnung';
const BAKERY = 'Uhrmacher Ordnung';

async function login(page: Page) {
	await page.context().clearCookies();
	await page.goto('/login');
	await page.getByLabel('Benutzername').fill(ADMIN.username);
	await page.getByLabel('Passwort', { exact: true }).fill(ADMIN.password);
	await page.getByRole('button', { name: 'Anmelden' }).click();
	await expect(page).toHaveURL('/');
}

async function book(page: Page, payee: string, amount: string, category?: string) {
	await page.goto('/buchungen');
	await page.getByRole('button', { name: 'Buchung erfassen' }).click();
	const sheet = page.getByRole('dialog', { name: 'Neue Buchung' });
	await sheet.getByLabel('Betrag in €').fill(amount);
	await sheet.getByLabel('Konto').selectOption({ label: ACCOUNT });
	if (category)
		await sheet.getByLabel('Kategorie', { exact: true }).selectOption({ label: category });
	await sheet.getByLabel('Empfänger/Zahler (optional)').fill(payee);
	await sheet.getByRole('button', { name: 'Buchen' }).click();
	await expect(sheet).toBeHidden();
}

const list = (page: Page) => page.getByRole('region', { name: 'Buchungen ohne Kategorie' });
const row = (page: Page, payee: string, amount: string) =>
	list(page).getByRole('link', { name: new RegExp(`${payee}.*${amount}`) });
const sheet = (page: Page) => page.getByRole('dialog', { name: 'Kategorie zuordnen' });

test('bookings without category are assigned, with suggestions and for all at once', async ({
	page
}) => {
	await login(page);
	await page.goto('/konten');
	await page.getByRole('button', { name: 'Konto anlegen' }).click();
	const create = page.getByRole('dialog', { name: 'Neues Konto' });
	await create.getByLabel('Name').fill(ACCOUNT);
	await create.getByLabel('Betrag in €').fill('500');
	await create.getByRole('button', { name: 'Anlegen' }).click();
	await expect(create).toBeHidden();

	// An earlier booking of the bookshop has a category: the others get it as suggestion.
	await book(page, BOOKS, '12', 'Einrichtung');
	await book(page, BOOKS, '20');
	await book(page, BOOKS, '15');
	await book(page, CIRCUS, '30');

	await page.goto('/buchungen');
	await page.getByRole('link', { name: /^Ohne Kategorie/ }).click();
	await expect(page).toHaveURL('/buchungen/ohne-kategorie');
	await expect(page.getByRole('region', { name: 'Fehlende Kategorien' })).toBeVisible();
	await expect(row(page, BOOKS, '20,00')).toBeVisible();
	await expect(row(page, BOOKS, '12,00')).toHaveCount(0);
	await expect(row(page, BOOKS, '20,00').locator('[data-suggestion]')).toHaveAttribute(
		'data-suggestion',
		'Haushalt › Einrichtung'
	);
	// Nothing is known about the circus yet.
	await expect(row(page, CIRCUS, '30,00').locator('[data-suggestion]')).toHaveCount(0);

	// The sheet: tapping a category assigns it.
	await row(page, CIRCUS, '30,00').click();
	await expect(sheet(page)).toBeVisible();
	await expect(sheet(page).getByRole('button', { name: /^Vorschlag/ })).toHaveCount(0);
	await sheet(page).getByPlaceholder('Kategorie suchen').fill('spo');
	await expect(sheet(page).getByRole('button', { name: 'Lebensmittel › Supermarkt' })).toHaveCount(
		0
	);
	await sheet(page).getByRole('button', { name: 'Freizeit › Sport' }).click();
	await expect(sheet(page)).toBeHidden();
	await expect(page.getByRole('status')).toHaveText('Eine Buchung → Freizeit › Sport eingeordnet.');
	await expect(row(page, CIRCUS, '30,00')).toHaveCount(0);

	// The choice is remembered for the payee: the next booking of the circus has it as suggestion.
	await book(page, CIRCUS, '18');
	await page.goto('/buchungen/ohne-kategorie');
	await row(page, CIRCUS, '18,00').click();
	await expect(sheet(page).getByText('für diesen Empfänger gemerkt')).toBeVisible();
	await sheet(page).getByRole('button', { name: 'Vorschlag: Freizeit › Sport' }).click();
	await expect(sheet(page)).toBeHidden();
	await expect(row(page, CIRCUS, '18,00')).toHaveCount(0);

	// Filter by suggested category, then take it over for all bookings shown.
	await page
		.getByRole('navigation', { name: 'Nach Vorschlag filtern' })
		.getByRole('link', { name: /Haushalt › Einrichtung/ })
		.click();
	await expect(page).toHaveURL(/vorschlag=/);
	await expect(row(page, BOOKS, '20,00')).toBeVisible();
	await expect(row(page, BOOKS, '15,00')).toBeVisible();
	await page.getByRole('button', { name: 'Vorschlag für alle übernehmen' }).click();
	await expect(page.getByRole('status')).toContainText('→ Haushalt › Einrichtung eingeordnet.');
	await expect(row(page, BOOKS, '20,00')).toHaveCount(0);
	await expect(row(page, BOOKS, '15,00')).toHaveCount(0);

	// Similar bookings of the same payee get the category, too.
	await book(page, KIOSK, '3');
	await book(page, KIOSK, '4');
	await page.goto('/buchungen/ohne-kategorie');
	await row(page, KIOSK, '4,00').click();
	await expect(
		sheet(page).getByRole('switch', { name: /Auch die gleichartige Buchung/ })
	).toBeChecked();
	await sheet(page).getByRole('button', { name: 'Lebensmittel › Getränke' }).click();
	await expect(page.getByRole('status')).toHaveText(
		'2 Buchungen → Lebensmittel › Getränke eingeordnet.'
	);
	await expect(row(page, KIOSK, '3,00')).toHaveCount(0);

	// The booking list shows the categories.
	await page.goto(`/buchungen?q=${encodeURIComponent(KIOSK)}`);
	await expect(
		page.getByRole('main').getByRole('link', { name: /Kiosk Ordnung.*3,00/ })
	).toContainText('Getränke');
	await page.goto(`/buchungen?q=${encodeURIComponent(BOOKS)}`);
	await expect(
		page.getByRole('main').getByRole('link', { name: /Bücherstube Ordnung.*15,00/ })
	).toContainText('Einrichtung');

	// Several bookings at once: tick them, then choose one category for all.
	await book(page, GARDEN, '7');
	await book(page, BAKERY, '8');
	await page.goto('/buchungen/ohne-kategorie');
	await page.getByRole('button', { name: 'Auswählen', exact: true }).click();
	const bar = page.getByRole('group', { name: 'Auswahl' });
	await expect(bar).toContainText('Nichts ausgewählt');
	await expect(bar.getByRole('button', { name: 'Kategorie zuordnen' })).toBeDisabled();
	await list(page).getByLabel(`${GARDEN} auswählen`).check();
	await list(page).getByLabel(`${BAKERY} auswählen`).check();
	await expect(bar).toContainText(/2 Buchungen ausgewählt · −15,00\s€/);
	await bar.getByRole('button', { name: 'Kategorie zuordnen' }).click();
	const many = page.getByRole('dialog', { name: 'Auswahl einordnen' });
	await expect(many).toContainText('2 Buchungen');
	await many.getByRole('button', { name: 'Lebensmittel › Getränke' }).click();
	await expect(many).toBeHidden();
	await expect(page.getByRole('status')).toHaveText(
		'2 Buchungen → Lebensmittel › Getränke eingeordnet.'
	);
	// Selecting has ended, the two are gone.
	await expect(bar).toBeHidden();
	await expect(row(page, GARDEN, '7,00')).toHaveCount(0);
	await expect(row(page, BAKERY, '8,00')).toHaveCount(0);

	// Done with the account: archived, so later tests do not see its bookings.
	await page.goto('/konten');
	await page.getByRole('link', { name: new RegExp(ACCOUNT) }).click();
	await openTab(page, 'Bearbeiten');
	await page.getByRole('button', { name: 'Archivieren' }).click();
	await expect(page.getByRole('status')).toContainText('Konto archiviert');
});
