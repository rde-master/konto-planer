import { expect, test, type Page } from '@playwright/test';
import { openTab } from './reiter';
import { todayBerlin } from '../../src/lib/dates';
import { addDays } from '../../src/lib/recurring';

// The list of recurring items: search, filter, order, the marks of a row – and an item
// without a category takes the category of its booking.
test.describe.configure({ mode: 'serial' });

const ADMIN = { username: 'erika', password: 'sehr-geheim-123' };
const ACCOUNT = 'Listenkonto';
const today = todayBerlin();

async function login(page: Page) {
	await page.context().clearCookies();
	await page.goto('/login');
	await page.getByLabel('Benutzername').fill(ADMIN.username);
	await page.getByLabel('Passwort', { exact: true }).fill(ADMIN.password);
	await page.getByRole('button', { name: 'Anmelden' }).click();
	await expect(page).toHaveURL('/');
}

async function createItem(
	page: Page,
	o: { name: string; amount: string; interval?: string; category?: string; income?: boolean }
) {
	await page.goto('/dauerposten?konto=alle');
	await page.getByRole('button', { name: 'Dauerposten anlegen' }).click();
	const sheet = page.getByRole('dialog', { name: 'Neuer Dauerposten' });
	if (o.income) await sheet.getByText('Einnahme', { exact: true }).click();
	await sheet.getByLabel('Bezeichnung', { exact: true }).fill(o.name);
	await sheet.getByLabel('Betrag in €').fill(o.amount);
	await sheet.getByLabel('Konto').selectOption({ label: ACCOUNT });
	if (o.category) await sheet.getByLabel('Kategorie').selectOption({ label: o.category });
	if (o.interval) await sheet.getByLabel('Intervall').selectOption({ label: o.interval });
	// In the future: nothing is booked provisionally yet.
	await sheet.getByLabel('Erste Fälligkeit').fill(addDays(today, 5));
	await sheet.getByRole('button', { name: 'Anlegen' }).click();
	await expect(sheet).toBeHidden();
}

const section = (page: Page) => page.getByRole('region', { name: ACCOUNT });
const rows = (page: Page) => section(page).getByRole('listitem');

test('the list is searched, filtered and ordered; rows show rhythm and category', async ({
	page
}) => {
	await login(page);
	await page.goto('/konten');
	await page.getByRole('button', { name: 'Konto anlegen' }).click();
	const account = page.getByRole('dialog', { name: 'Neues Konto' });
	await account.getByLabel('Name').fill(ACCOUNT);
	await account.getByLabel('Betrag in €').fill('2.000');
	await account.getByRole('button', { name: 'Anlegen' }).click();
	await expect(account).toBeHidden();

	await createItem(page, { name: 'Listenfilm', amount: '13,99', category: 'Abos und Streaming' });
	await createItem(page, { name: 'Listenfunk', amount: '55,08', interval: 'Vierteljährlich' });
	await createItem(page, { name: 'Listenlohn', amount: '2.100', income: true });

	// One plus on the phone: the round one creates an item here.
	await page.goto('/dauerposten?konto=alle');
	await expect(page.getByRole('button', { name: 'Dauerposten anlegen' })).toHaveCount(1);
	await expect(page.getByRole('button', { name: 'Schnellerfassung' })).toHaveCount(0);

	// Marks of a row: the rhythm in its colour, the category with its dot.
	const film = rows(page).filter({ hasText: 'Listenfilm' });
	await expect(film.locator('[data-interval="monthly"]')).toHaveText('monatlich');
	await expect(film.locator('[data-category]')).toContainText('Abos und Streaming');
	await expect(film.locator('[data-category-dots]')).toHaveCount(1);
	const funk = rows(page).filter({ hasText: 'Listenfunk' });
	await expect(funk.locator('[data-interval="quarterly"]')).toHaveText('vierteljährlich');
	// Longer rhythms say what they mean per month; monthly ones need no such line.
	await expect(funk.locator('[data-monthly-share]')).toHaveText(/1\/3 = 18,36\s€ im Monat/);
	await expect(film.locator('[data-monthly-share]')).toHaveCount(0);
	await expect(funk.locator('[data-category-dots]')).toHaveCount(0);
	const colors = await Promise.all(
		[film, funk].map((r) =>
			r.locator('[data-interval]').evaluate((e) => getComputedStyle(e).backgroundColor)
		)
	);
	expect(colors[0]).not.toBe(colors[1]);

	// Search: filters while typing and lands in the address.
	await page.getByLabel('Dauerposten suchen').fill('listenf');
	await expect(rows(page)).toHaveCount(2);
	await expect(page).toHaveURL(/q=listenf/);
	await expect(page.getByRole('status').filter({ hasText: 'Dauerposten –' })).toContainText(
		/^\s*2 von \d+ Dauerposten/
	);

	// Filter by rhythm, and what the filter leaves is summed up.
	await page.getByLabel('Nach Rhythmus filtern').selectOption({ label: 'vierteljährlich' });
	await expect(rows(page)).toHaveCount(1);
	await expect(rows(page)).toContainText('Listenfunk');
	await expect(section(page)).toContainText(/Ausgaben 18,36\s€/);

	// The filter survives a visit to the item.
	await rows(page).getByRole('link').click();
	await expect(page.getByRole('heading', { level: 1, name: 'Listenfunk' })).toBeVisible();
	await page.locator('main header').getByRole('link').click();
	await expect(page).toHaveURL(/rhythmus=quarterly/);
	await expect(rows(page)).toHaveCount(1);

	await page.getByRole('button', { name: 'Filter zurücksetzen' }).click();
	await expect(page).toHaveURL(/\/dauerposten\?konto=alle$/);
	await expect(page.getByLabel('Dauerposten suchen')).toHaveValue('');
	await expect(rows(page)).toHaveCount(3);

	// Kind and category.
	await page.getByLabel('Nach Art filtern').selectOption({ label: 'Einnahmen' });
	await expect(rows(page)).toHaveCount(1);
	await expect(rows(page)).toContainText('Listenlohn');
	await page.getByLabel('Nach Art filtern').selectOption({ label: 'Alle Arten' });
	await page.getByLabel('Nach Kategorie filtern').selectOption({ label: 'Freizeit' });
	await expect(rows(page)).toHaveCount(1);
	await expect(rows(page)).toContainText('Listenfilm');
	await page.getByLabel('Nach Kategorie filtern').selectOption({ label: 'Alle Kategorien' });

	// Order: by amount the salary leads, by name the film.
	await page.getByLabel('Sortieren nach').selectOption({ label: 'Sortiert: Betrag' });
	await expect(page).toHaveURL(/sortierung=betrag/);
	await expect(rows(page).first()).toContainText('Listenlohn');
	await expect(rows(page).last()).toContainText('Listenfilm');
	await page.getByLabel('Sortieren nach').selectOption({ label: 'Sortiert: Name' });
	await expect(rows(page).first()).toContainText('Listenfilm');
	await expect(rows(page).last()).toContainText('Listenlohn');

	// Nothing fits: the way back is offered.
	await page.getByLabel('Dauerposten suchen').fill('gibtesnicht');
	await expect(page.getByText('Kein Dauerposten passt')).toBeVisible();
	await page.getByRole('button', { name: 'Filter zurücksetzen' }).click();
	await expect(rows(page)).toHaveCount(3);
});

test('an item without a category takes the category of its booking', async ({ page }) => {
	await login(page);
	await page.goto('/buchungen');
	await page.getByRole('button', { name: 'Buchung erfassen' }).click();
	const sheet = page.getByRole('dialog', { name: 'Neue Buchung' });
	await sheet.getByLabel('Betrag in €').fill('55,08');
	await sheet.getByLabel('Konto').selectOption({ label: ACCOUNT });
	await sheet.getByLabel('Kategorie').selectOption({ label: 'Supermarkt' });
	await sheet.getByLabel('Empfänger/Zahler (optional)').fill('Funkhaus Listen');
	await sheet.getByRole('button', { name: 'Buchen' }).click();
	await expect(sheet).toBeHidden();

	await page.goto('/buchungen?q=Funkhaus');
	await page
		.getByRole('main')
		.getByRole('link', { name: /Funkhaus Listen.*55,08/ })
		.click();
	await openTab(page, 'Aktionen');
	await page.getByRole('button', { name: 'Dauerposten zuordnen' }).click();
	const assign = page.getByRole('dialog', { name: 'Dauerposten zuordnen' });
	await assign.getByLabel('Dauerposten').selectOption({ label: 'Listenfunk' });
	await assign.getByRole('button', { name: 'Zuordnen' }).click();
	await expect(assign).toBeHidden();

	// The list knows the category now – with its dot, and in the filter.
	await page.goto('/dauerposten?q=listenfunk');
	const funk = rows(page).filter({ hasText: 'Listenfunk' });
	await expect(funk.locator('[data-category]')).toContainText('Supermarkt');
	await expect(funk.locator('[data-category-dots]')).toHaveCount(1);
	// It is entered at the item itself.
	await funk.getByRole('link').click();
	await expect(page.getByRole('main')).toContainText('Supermarkt');

	// An item that has a category keeps it, whatever its bookings say.
	await page.goto('/dauerposten?q=listenfilm');
	await expect(rows(page).locator('[data-category]')).toContainText('Abos und Streaming');
});

test('the overview sums up each account and the categories, and opens the list of an account', async ({
	page
}) => {
	await login(page);
	await page.goto('/dauerposten');
	await expect(page.getByRole('heading', { level: 1, name: 'Dauerposten' })).toBeVisible();
	await expect(page.getByRole('region', { name: 'Pro Monat' })).toContainText('Einnahmen');
	await expect(page.locator('[data-monthly-hint]')).toContainText('Jahresbeiträge zählen mit 1/12');

	// Listenfilm 13,99 € monthly and Listenfunk 55,08 € quarterly (18,36 € a month), Listenlohn.
	const card = page.getByRole('link', { name: `${ACCOUNT}: 3 Dauerposten` });
	await expect(card).toContainText(/\+2\.100,00\s€/);
	await expect(card).toContainText(/−32,35\s€/);
	await expect(card.locator('[data-net]')).toHaveText(/\+2\.067,65\s€/);

	// The account opens with the tiles of its categories; the rows are one tap away.
	await card.click();
	await expect(page).toHaveURL(/konto=/);
	await expect(page).not.toHaveURL(/ansicht=/);
	await expect(page.getByRole('heading', { level: 1, name: ACCOUNT })).toBeVisible();
	await expect(rows(page)).toHaveCount(0);

	// Above the list: what falls due in the next twelve months.
	const outlook = page.getByRole('region', { name: 'Die nächsten 12 Monate' });
	await expect(
		outlook.getByRole('img', { name: 'Fälligkeiten der nächsten 12 Monate' })
	).toBeVisible();
	await expect(outlook.locator('[data-outlook]')).toContainText(/Ausgaben .* · Einnahmen/);

	// The categories as tiles with their monthly sums; a tile lists its items.
	const view = page.getByRole('group', { name: 'Ansicht' });
	await expect(view.getByRole('button').first()).toHaveText('Kategorien');
	await expect(view.getByRole('button', { name: 'Kategorien' })).toHaveAttribute(
		'aria-pressed',
		'true'
	);
	const expenses = page.getByRole('region', { name: 'Ausgaben nach Kategorie' });
	await expect(expenses.locator('[data-category-tile]')).toHaveCount(2);
	await expect(expenses.getByRole('heading')).toContainText(/32,35\s€ im Monat/);
	// Main categories (the first test gave the items theirs); the income has none.
	await expect(expenses.locator('[data-category-tile="expense:Lebensmittel"]')).toContainText(
		/18,36\s€/
	);
	// Each tile names its subcategories with their sums.
	await expect(
		expenses.locator('[data-category-tile="expense:Freizeit"] [data-tile-sub="Abos und Streaming"]')
	).toContainText(/Abos und Streaming\s*13,99\s€/);
	await expect(
		page.getByRole('region', { name: 'Einnahmen nach Kategorie' }).locator('[data-category-tile]')
	).toContainText(/Ohne Kategorie\s*2\.100,00\s€/);
	await expect(outlook.locator('[data-outlook]')).toContainText(/€\. Am meisten im /);
	await expenses.getByRole('link', { name: /^Freizeit: 13,99\s€ im Monat, 1 Dauerposten/ }).click();
	await expect(page).toHaveURL(/art=ausgaben/);
	await expect(page).not.toHaveURL(/ansicht=/);
	await expect(rows(page)).toHaveCount(1);
	await expect(rows(page)).toContainText('Listenfilm');
	// Back: the tiles again; "Liste" shows every row.
	await page.goBack();
	await expect(expenses.locator('[data-category-tile]')).toHaveCount(2);
	await view.getByRole('button', { name: 'Liste' }).click();
	await expect(page).toHaveURL(/ansicht=liste/);
	await expect(rows(page)).toHaveCount(3);
	await rows(page).filter({ hasText: 'Listenlohn' }).getByRole('link').click();
	await expect(page.getByRole('heading', { level: 1, name: 'Listenlohn' })).toBeVisible();
	await page.locator('main header').getByRole('link').click();
	await expect(page.getByRole('heading', { level: 1, name: ACCOUNT })).toBeVisible();
	await page.locator('main header').getByRole('link').click();
	await expect(page.getByRole('heading', { level: 1, name: 'Dauerposten' })).toBeVisible();

	// Categories of the income: a tap lists the items of one category.
	const categories = page.getByRole('region', { name: 'Kategorien' });
	await categories.getByRole('button', { name: 'Einnahmen' }).click();
	await expect(categories.getByRole('button', { name: 'Einnahmen' })).toHaveAttribute(
		'aria-pressed',
		'true'
	);
	await categories
		.getByRole('list', { name: 'Einnahmen je Kategorie' })
		.locator('[data-category-total="ohne"]')
		.click();
	await expect(page).toHaveURL(/art=einnahmen/);
	await expect(page).toHaveURL(/kategorie=ohne/);
	await expect(rows(page)).toHaveCount(1);
	await expect(rows(page)).toContainText('Listenlohn');

	// The search of the overview searches every account.
	await page.goto('/dauerposten');
	await page.getByLabel('Dauerposten suchen').fill('Listenfilm');
	await page.getByLabel('Dauerposten suchen').press('Enter');
	await expect(page.getByRole('heading', { level: 1, name: 'Alle Dauerposten' })).toBeVisible();
	await expect(rows(page)).toHaveCount(1);
});
