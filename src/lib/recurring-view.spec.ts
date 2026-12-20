import { describe, expect, it } from 'vitest';
import {
	categoryTiles,
	dueOutlook,
	monthTitle,
	outlookLabel,
	peakMonth,
	type ViewItem
} from './recurring-view';

const TODAY = '2026-12-10';
const giro = { id: 'g', name: 'Girokonto', color: 'blue', level: 'edit' };
const savings = { id: 's', name: 'Sparbuch', color: 'green', level: 'view' };

let n = 0;
function item(p: Partial<ViewItem>): ViewItem {
	const amount = p.amount ?? 1000;
	return {
		id: `i${++n}`,
		kind: 'expense',
		accountId: giro.id,
		targetAccountId: null,
		interval: 'monthly',
		customEvery: null,
		customUnit: null,
		amount,
		amounts: [{ amount, validFrom: '2026-01-01' }],
		startDate: '2026-01-15',
		endDate: null,
		nextDue: '2026-12-15',
		pauseFrom: null,
		pauseUntil: null,
		archivedAt: null,
		account: giro,
		targetAccount: null,
		category: null,
		...p
	};
}

const housing = { name: 'Wohnen', color: 'orange', parentName: null };
const power = { name: 'Strom', color: 'orange', parentName: 'Wohnen' };
const food = { name: 'Lebensmittel', color: 'green', parentName: null };
const salary = { name: 'Gehalt', color: 'blue', parentName: null };
const transfer = item({
	kind: 'transfer',
	amount: 20000,
	targetAccountId: savings.id,
	targetAccount: savings
});

describe('dueOutlook', () => {
	it('puts every due date into its month with the amount valid then', () => {
		const items = [
			// Monthly 10 €, from March 12 €.
			item({
				amounts: [
					{ amount: 1000, validFrom: '2026-01-01' },
					{ amount: 1200, validFrom: '2027-03-01' }
				]
			}),
			// Yearly in May.
			item({ amount: 24000, interval: 'yearly', startDate: '2026-05-04', nextDue: '2027-05-04' }),
			item({ kind: 'income', amount: 300000, startDate: '2026-01-25' })
		];
		const months = dueOutlook(items, 'g', TODAY);
		expect(months).toHaveLength(12);
		expect(months[0]).toEqual({ month: '2026-12', expense: 1000, income: 300000 });
		expect(months[2]).toEqual({ month: '2027-02', expense: 1000, income: 300000 });
		expect(months[3].expense).toBe(1200);
		expect(months[5]).toEqual({ month: '2027-05', expense: 25200, income: 300000 });
		expect(months[11].month).toBe('2027-11');
	});

	it('moves a due date to the next bank day, also into the next month', () => {
		// 31 January 2027 is a Sunday: paid on 1 February.
		const late = item({ startDate: '2026-01-31', nextDue: '2026-12-31' });
		const months = dueOutlook([late], 'g', TODAY);
		// 31 December is a Thursday; 28 February 2027 a Sunday again (paid on 1 March).
		expect(months.slice(0, 4).map((m) => m.expense)).toEqual([1000, 0, 1000, 2000]);
		// 31 October 2026 is a Saturday: paid in November, as the payment of 30 November.
		expect(dueOutlook([late], 'g', '2026-11-03')[0].expense).toBe(2000);
	});

	it('leaves out archived items, ended rhythms and pauses; counts transfers on both sides', () => {
		const items = [
			item({ archivedAt: '2026-11-01' }),
			item({ endDate: '2027-01-31' }),
			item({ pauseFrom: '2027-02-01', pauseUntil: '2027-03-31' }),
			transfer
		];
		const all = dueOutlook(items, null, TODAY);
		expect(all.slice(0, 5).map((m) => m.expense)).toEqual([22000, 22000, 20000, 20000, 21000]);
		// Across all accounts the transfer is also income where it arrives.
		expect(all[0].income).toBe(20000);
		// On the account the transfer is an expense, on the savings account income.
		expect(dueOutlook([transfer], 'g', TODAY)[0].expense).toBe(20000);
		expect(dueOutlook([transfer], 's', TODAY)[0].income).toBe(20000);
	});

	it('leaves transfers out when they do not count', () => {
		expect(dueOutlook([transfer], null, TODAY, 12, false)[0]).toMatchObject({
			expense: 0,
			income: 0
		});
		expect(dueOutlook([transfer, item({})], 'g', TODAY, 12, false)[0].expense).toBe(1000);
	});
});

describe('outlookLabel / peakMonth', () => {
	it('names the month, with the year in the first month and in January', () => {
		expect(outlookLabel('2026-12', true)).toBe('Dez. 26');
		expect(outlookLabel('2027-01', false)).toBe('Jan. 27');
		expect(outlookLabel('2027-03', false)).toBe('März');
		expect(monthTitle('2027-05')).toBe('Mai 2027');
	});

	it('finds the month with the most expenses', () => {
		const m = (month: string, expense: number) => ({ month, expense, income: 0 });
		expect(peakMonth([m('2026-12', 10), m('2027-01', 30), m('2027-02', 30)])?.month).toBe(
			'2027-01'
		);
		expect(peakMonth([m('2026-12', 0)])).toBeNull();
	});
});

describe('categoryTiles', () => {
	const items = [
		item({ kind: 'income', amount: 300000, category: salary }),
		item({ amount: 90000, category: housing }),
		item({ amount: 7200, interval: 'quarterly', category: power }),
		item({ amount: 12000, interval: 'yearly', category: food }),
		item({ amount: 5000 }),
		transfer,
		// Paused and ended items are counted but cost nothing; archived ones are not shown.
		item({ amount: 99900, pauseFrom: '2026-12-01', pauseUntil: null, category: food }),
		item({ amount: 99900, nextDue: null, category: food }),
		item({ amount: 99900, archivedAt: '2026-11-01', category: housing })
	];

	it('sums the main categories per month, without category and transfers last', () => {
		const groups = categoryTiles(items, 'g', TODAY);
		expect(groups.map((g) => g.side)).toEqual(['expense', 'income']);
		const [expense, income] = groups;
		expect(expense.tiles.map((t) => [t.name, t.amount, t.count])).toEqual([
			['Wohnen', 92400, 2],
			['Lebensmittel', 1000, 3],
			[null, 5000, 1],
			['Umbuchungen', 20000, 1]
		]);
		expect(expense.tiles.map((t) => t.key)).toEqual([
			'expense:Wohnen',
			'expense:Lebensmittel',
			'expense:ohne',
			'expense:transfer'
		]);
		expect(expense.total).toBe(118400);
		// Subcategories, the main category itself ("allgemein") last.
		expect(expense.tiles[0].subs).toEqual([
			{ name: 'Strom', amount: 2400, count: 1 },
			{ name: null, amount: 90000, count: 1 }
		]);
		expect(expense.tiles[1].subs).toEqual([{ name: null, amount: 1000, count: 3 }]);
		expect(expense.tiles[3].subs).toEqual([]);
		expect(income.tiles).toMatchObject([{ name: 'Gehalt', amount: 300000, color: 'blue' }]);
	});

	it('shows the transfer as income on the receiving account', () => {
		expect(categoryTiles(items, 's', TODAY)).toMatchObject([
			{ side: 'income', total: 20000, tiles: [{ type: 'transfer', amount: 20000 }] }
		]);
	});

	it('counts transfers as expense and income across all accounts', () => {
		const groups = categoryTiles(items, null, TODAY);
		expect(groups.map((g) => g.side)).toEqual(['expense', 'income']);
		expect(groups[0].tiles.at(-1)).toMatchObject({ key: 'expense:transfer', amount: 20000 });
		expect(groups[1].tiles.at(-1)).toMatchObject({ key: 'income:transfer', amount: 20000 });
		expect(groups[1].total).toBe(320000);
	});

	it('keeps every transfer in the tile "Umbuchungen" outside the total when they do not count', () => {
		const saving = { name: 'Sparen', color: 'yellow', parentName: null };
		const withCategory = item({
			kind: 'transfer',
			amount: 30000,
			targetAccountId: savings.id,
			targetAccount: savings,
			category: saving
		});
		const [expense] = categoryTiles([...items, withCategory], 'g', TODAY, [], false);
		expect(expense.tiles.at(-1)).toMatchObject({
			key: 'expense:transfer',
			amount: 50000,
			count: 2,
			counted: false
		});
		expect(expense.tiles.some((t) => t.name === 'Sparen')).toBe(false);
		expect(expense.total).toBe(98400);
	});

	it('puts a transfer with a category into the tile of its category on both sides', () => {
		const saving = { name: 'Sparen', color: 'yellow', parentName: null };
		const withCategory = item({
			kind: 'transfer',
			amount: 30000,
			targetAccountId: savings.id,
			targetAccount: savings,
			category: saving
		});
		const [expense, income] = categoryTiles([withCategory], null, TODAY);
		expect(expense.tiles).toMatchObject([{ key: 'expense:Sparen', amount: 30000, count: 1 }]);
		expect(income.tiles).toMatchObject([{ key: 'income:Sparen', amount: 30000, count: 1 }]);
		// Without a view of the target only the side that leaves counts.
		const hidden = { ...withCategory, targetAccount: { ...savings, level: null } };
		expect(categoryTiles([hidden], null, TODAY).map((g) => g.side)).toEqual(['expense']);
	});

	it('adds the credit cards debited from the account', () => {
		const card = { id: 'k', name: 'Kreditkarte', color: 'red', count: 2, amount: 2499 };
		const refund = { id: 'r', name: 'Gutschriftkarte', color: 'teal', count: 1, amount: -500 };
		const [expense, income] = categoryTiles(items, 'g', TODAY, [card, refund]);
		expect(expense.tiles.at(-1)).toMatchObject({
			type: 'card',
			cardId: 'k',
			name: 'Kreditkarte',
			amount: 2499,
			count: 2
		});
		expect(expense.total).toBe(118400 + 2499);
		expect(income.tiles.at(-1)).toMatchObject({ type: 'card', cardId: 'r', amount: 500 });
	});
});
