import { describe, expect, it } from 'vitest';
import {
	categoryTiles,
	dueOutlook,
	monthTitle,
	outlookLabel,
	peakMonth,
	sideOn,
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

describe('sideOn', () => {
	it('takes the effect on the account, across all accounts transfers count nowhere', () => {
		expect(sideOn(transfer, 'g')).toBe(-1);
		expect(sideOn(transfer, 's')).toBe(1);
		expect(sideOn(transfer, null)).toBe(0);
		expect(sideOn(item({ kind: 'income' }), null)).toBe(1);
		expect(sideOn(item({}), 'x')).toBe(0);
	});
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

	it('leaves out archived items, ended rhythms, pauses and, across all accounts, transfers', () => {
		const items = [
			item({ archivedAt: '2026-11-01' }),
			item({ endDate: '2027-01-31' }),
			item({ pauseFrom: '2027-02-01', pauseUntil: '2027-03-31' }),
			transfer
		];
		const all = dueOutlook(items, null, TODAY).map((m) => m.expense);
		expect(all.slice(0, 5)).toEqual([2000, 2000, 0, 0, 1000]);
		// On the account the transfer is an expense, on the savings account income.
		expect(dueOutlook([transfer], 'g', TODAY)[0].expense).toBe(20000);
		expect(dueOutlook([transfer], 's', TODAY)[0].income).toBe(20000);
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

	it('gives transfers a group of their own across all accounts', () => {
		const groups = categoryTiles(items, null, TODAY);
		expect(groups.map((g) => g.side)).toEqual(['expense', 'income', 'transfer']);
		expect(groups[0].tiles.some((t) => t.type === 'transfer')).toBe(false);
		expect(groups[2].tiles).toMatchObject([{ key: 'transfer:transfer', amount: 20000 }]);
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
