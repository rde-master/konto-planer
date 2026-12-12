import { describe, expect, it } from 'vitest';
import {
	ALL_ACCOUNTS,
	EMPTY_LIST_FILTER,
	INTERVAL_COLORS,
	NO_CATEGORY,
	categoryLabel,
	compareList,
	isFiltered,
	latestCategory,
	listOptions,
	listQuery,
	mainCategory,
	listTitle,
	matchesList,
	replacedName,
	parseListFilter,
	defaultView,
	viewOf,
	showsList,
	type ListFilter,
	type ListItem
} from './recurring-list';
import { INTERVALS } from './recurring';

const item = (o: Partial<ListItem> & { name: string }): ListItem => ({
	kind: 'expense',
	counterparty: null,
	iban: null,
	note: null,
	interval: 'monthly',
	amount: 1000,
	nextDue: '2026-12-01',
	category: null,
	...o
});

const rent = item({
	name: 'Miete',
	altName: 'Wohnung Musterweg',
	counterparty: 'Hausverwaltung Muster',
	iban: 'DE09123456780001234567',
	amount: 115000,
	category: { name: 'Miete', parentName: 'Wohnen' }
});
const power = item({
	name: 'Strom',
	amount: 8900,
	nextDue: '2026-12-15',
	category: { name: 'Strom', parentName: 'Wohnen' }
});
const fee = item({
	name: 'Rundfunkbeitrag',
	interval: 'quarterly',
	amount: 5508,
	nextDue: '2026-12-15',
	category: { name: 'Wohnen', parentName: null }
});
const salary = item({
	name: 'Gehalt',
	kind: 'income',
	amount: 348000,
	nextDue: '2026-11-27',
	category: { name: 'Gehalt', parentName: 'Einkommen' }
});
const saving = item({
	name: 'Sparplan',
	kind: 'transfer',
	amount: 30000,
	accountId: 'giro',
	targetAccountId: 'savings'
});
const gym = item({ name: 'Fitnessstudio', note: 'Vertrag 4711', nextDue: null, amount: 3490 });
const all = [rent, power, fee, salary, saving, gym];

const filter = (f: Partial<ListFilter>): ListFilter => ({ ...EMPTY_LIST_FILTER, ...f });
const names = (f: Partial<ListFilter>) =>
	all.filter((i) => matchesList(i, filter(f))).map((i) => i.name);

describe('parseListFilter / listQuery', () => {
	it('is empty without parameters', () => {
		expect(parseListFilter(new URLSearchParams())).toEqual(EMPTY_LIST_FILTER);
		expect(listQuery(EMPTY_LIST_FILTER)).toBe('');
	});

	it('reads and writes every part', () => {
		const f = parseListFilter(
			new URLSearchParams(
				'konto=acc-1&q=%20miete%20&art=ausgaben&kategorie=Wohnen&rhythmus=quarterly&sortierung=betrag&ansicht=kategorien'
			)
		);
		expect(f).toEqual({
			text: 'miete',
			kind: 'expense',
			category: 'Wohnen',
			interval: 'quarterly',
			sort: 'amount',
			account: 'acc-1',
			view: 'categories'
		});
		expect(parseListFilter(new URLSearchParams(listQuery(f)))).toEqual(f);
	});

	it('ignores values it does not know', () => {
		expect(
			parseListFilter(
				new URLSearchParams('art=alles&rhythmus=once&sortierung=zufall&aus=abc&ansicht=kacheln')
			)
		).toEqual(EMPTY_LIST_FILTER);
	});

	it('shows the overview only without account, filter and order', () => {
		expect(showsList(EMPTY_LIST_FILTER)).toBe(false);
		expect(showsList(filter({ account: ALL_ACCOUNTS }))).toBe(true);
		expect(showsList(filter({ account: 'acc-1' }))).toBe(true);
		// The tiles on their own show those of every account.
		expect(showsList(filter({ view: 'categories' }))).toBe(true);
		// Older links with a filter keep opening the list.
		expect(showsList(filter({ category: 'Wohnen' }))).toBe(true);
		expect(showsList(filter({ sort: 'name' }))).toBe(true);
	});

	it('counts the order alone not as a filter', () => {
		expect(isFiltered(filter({ sort: 'name' }))).toBe(false);
		expect(isFiltered(filter({ text: ' ' }))).toBe(false);
		expect(isFiltered(filter({ interval: 'yearly' }))).toBe(true);
	});

	it('opens an account with the tiles, every account and a filtered list with rows', () => {
		expect(defaultView(filter({ account: 'acc-1' }))).toBe('categories');
		expect(defaultView(filter({ account: ALL_ACCOUNTS }))).toBe('list');
		expect(defaultView(filter({ account: 'acc-1', kind: 'expense' }))).toBe('list');
		expect(viewOf(filter({ account: 'acc-1', view: 'list' }))).toBe('list');
		// Only a choice other than the default goes into the address.
		expect(listQuery(filter({ account: 'acc-1', view: 'categories' }))).toBe('konto=acc-1');
		expect(listQuery(filter({ account: 'acc-1', view: 'list' }))).toBe('konto=acc-1&ansicht=liste');
		expect(parseListFilter(new URLSearchParams('konto=acc-1&ansicht=liste')).view).toBe('list');
		expect(parseListFilter(new URLSearchParams('konto=acc-1')).view).toBeNull();
	});
});

describe('listTitle', () => {
	it('shows the alternative name only if wanted and present', () => {
		expect(listTitle(rent, true)).toBe('Wohnung Musterweg');
		expect(listTitle(rent, false)).toBe('Miete');
		expect(listTitle(power, true)).toBe('Strom');
		expect(listTitle({ name: 'Strom', altName: '  ' }, true)).toBe('Strom');
	});

	it('names the item itself where the title is the alternative name', () => {
		expect(replacedName(rent, true)).toBe('Miete');
		expect(replacedName(rent, false)).toBeNull();
		expect(replacedName(power, true)).toBeNull();
	});

	it('sorts by the title that is shown', () => {
		const byName = (alt: boolean) =>
			[rent, power].sort((a, b) => compareList(a, b, 'name', alt)).map((i) => i.name);
		expect(byName(false)).toEqual(['Miete', 'Strom']);
		// "Strom" before "Wohnung Musterweg".
		expect(byName(true)).toEqual(['Strom', 'Miete']);
	});
});

describe('matchesList', () => {
	it('searches name, payee, category, IBAN and note – every word must occur', () => {
		expect(names({ text: 'miete' })).toEqual(['Miete']);
		expect(names({ text: 'HAUSVERWALTUNG' })).toEqual(['Miete']);
		expect(names({ text: 'musterweg' })).toEqual(['Miete']);
		expect(names({ text: 'wohnen' })).toEqual(['Miete', 'Strom', 'Rundfunkbeitrag']);
		expect(names({ text: 'wohnen strom' })).toEqual(['Strom']);
		expect(names({ text: 'DE09 1234' })).toEqual(['Miete']);
		expect(names({ text: '4711' })).toEqual(['Fitnessstudio']);
		expect(names({ text: 'gibt es nicht' })).toEqual([]);
	});

	it('filters by kind and rhythm', () => {
		// Across all accounts a transfer is an expense and income at once.
		expect(names({ kind: 'income' })).toEqual(['Gehalt', 'Sparplan']);
		expect(names({ kind: 'transfer' })).toEqual(['Sparplan']);
		expect(names({ interval: 'quarterly' })).toEqual(['Rundfunkbeitrag']);
	});

	it('takes a transfer as expense where it leaves and as income where it arrives', () => {
		const on = (kind: ListFilter['kind'], accountId: string) =>
			matchesList(saving, filter({ kind }), accountId);
		expect([on('expense', 'giro'), on('income', 'giro')]).toEqual([true, false]);
		expect([on('expense', 'savings'), on('income', 'savings')]).toEqual([false, true]);
		expect(matchesList(saving, filter({ kind: 'expense' }))).toBe(true);
	});

	it('filters by main category, subcategories included', () => {
		expect(names({ category: 'Wohnen' })).toEqual(['Miete', 'Strom', 'Rundfunkbeitrag']);
		expect(names({ category: 'wohnen' })).toEqual(['Miete', 'Strom', 'Rundfunkbeitrag']);
		expect(names({ category: 'Strom' })).toEqual([]);
		// Transfers without a category are "Umbuchungen", not "without".
		expect(names({ category: NO_CATEGORY })).toEqual(['Fitnessstudio']);
	});

	it('combines the parts', () => {
		expect(names({ category: 'Wohnen', interval: 'monthly', text: 'str' })).toEqual(['Strom']);
	});
});

describe('compareList', () => {
	const sorted = (sort: ListFilter['sort']) =>
		[...all].sort((a, b) => compareList(a, b, sort)).map((i) => i.name);

	it('orders by next due date, ended items last, names between equals', () => {
		expect(sorted('due')).toEqual([
			'Gehalt',
			'Miete',
			'Sparplan',
			'Rundfunkbeitrag',
			'Strom',
			'Fitnessstudio'
		]);
	});

	it('orders by name', () => {
		expect(sorted('name')).toEqual([
			'Fitnessstudio',
			'Gehalt',
			'Miete',
			'Rundfunkbeitrag',
			'Sparplan',
			'Strom'
		]);
	});

	it('orders by amount, largest first', () => {
		expect(sorted('amount')).toEqual([
			'Gehalt',
			'Miete',
			'Sparplan',
			'Strom',
			'Rundfunkbeitrag',
			'Fitnessstudio'
		]);
	});

	it('orders by category, items without one last', () => {
		expect(sorted('category')).toEqual([
			'Gehalt',
			'Rundfunkbeitrag',
			'Miete',
			'Strom',
			'Fitnessstudio',
			'Sparplan'
		]);
	});
});

describe('listOptions', () => {
	it('offers only what occurs', () => {
		expect(listOptions(all)).toEqual({
			kinds: ['expense', 'income', 'transfer'],
			categories: ['Einkommen', 'Wohnen'],
			uncategorized: true,
			intervals: ['monthly', 'quarterly']
		});
	});

	it('does not count transfers as items without a category', () => {
		expect(listOptions([rent, saving]).uncategorized).toBe(false);
	});
});

describe('labels and colours', () => {
	it('names the category with its main category', () => {
		expect(categoryLabel(rent)).toBe('Wohnen › Miete');
		expect(categoryLabel(fee)).toBe('Wohnen');
		expect(categoryLabel(gym)).toBeNull();
		expect(mainCategory(rent)).toBe('Wohnen');
		expect(mainCategory(gym)).toBeNull();
	});

	it('has a colour of its own for every rhythm', () => {
		const colors = INTERVALS.map((i) => INTERVAL_COLORS[i]);
		expect(new Set(colors).size).toBe(INTERVALS.length);
	});
});

describe('latestCategory', () => {
	const row = (bookingDate: string, categoryId: string | null, hour = 8) => ({
		bookingDate,
		categoryId,
		createdAt: new Date(Date.UTC(2026, 10, 1, hour))
	});

	it('takes the category of the latest booking that has one', () => {
		expect(
			latestCategory([row('2026-09-01', 'old'), row('2026-11-01', 'new'), row('2026-10-01', 'mid')])
		).toBe('new');
		expect(latestCategory([row('2026-09-01', 'old'), row('2026-11-01', null)])).toBe('old');
	});

	it('lets the booking entered last decide on the same day', () => {
		expect(latestCategory([row('2026-11-01', 'late', 12), row('2026-11-01', 'early', 8)])).toBe(
			'late'
		);
	});

	it('is null without a categorised booking', () => {
		expect(latestCategory([])).toBeNull();
		expect(latestCategory([row('2026-11-01', null)])).toBeNull();
	});
});
