import { describe, expect, it } from 'vitest';
import {
	accountTotals,
	categoryTotals,
	isRunning,
	overallTotals,
	share,
	type DashboardItem
} from './recurring-dashboard';

const TODAY = '2026-12-10';
const giro = { id: 'g', name: 'Girokonto', color: 'blue', level: 'edit' };
const savings = { id: 's', name: 'Sparbuch', color: 'green', level: 'view' };
const hidden = { id: 'h', name: 'Fremd', color: 'red', level: null };

let n = 0;
function item(p: Partial<DashboardItem>): DashboardItem {
	return {
		id: `i${++n}`,
		kind: 'expense',
		accountId: giro.id,
		targetAccountId: null,
		interval: 'monthly',
		customEvery: null,
		customUnit: null,
		amount: 1000,
		nextDue: '2027-01-01',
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

const items = [
	item({
		kind: 'income',
		amount: 300000,
		category: { name: 'Gehalt', color: 'blue', parentName: null }
	}),
	item({ amount: 90000, category: housing }),
	item({ amount: 7200, interval: 'quarterly', category: power }),
	item({ amount: 12000, interval: 'yearly', category: food }),
	item({ amount: 5000 }),
	item({
		kind: 'transfer',
		amount: 20000,
		targetAccountId: savings.id,
		targetAccount: savings
	}),
	// Paused, ended and archived items do not count.
	item({ amount: 99900, pauseFrom: '2026-12-01', pauseUntil: null, category: housing }),
	item({ amount: 99900, nextDue: null, category: housing }),
	item({ amount: 99900, archivedAt: '2026-11-01', category: housing }),
	// A transfer to an account the viewer cannot see.
	item({ kind: 'transfer', amount: 10000, targetAccountId: hidden.id, targetAccount: hidden })
];

describe('isRunning', () => {
	it('needs a next due date, no pause today and no archive', () => {
		expect(isRunning(items[1], TODAY)).toBe(true);
		expect(isRunning(items[6], TODAY)).toBe(false);
		expect(isRunning(items[7], TODAY)).toBe(false);
		expect(isRunning(items[8], TODAY)).toBe(false);
	});
});

describe('overallTotals', () => {
	it('sums income and expenses per month, transfers on each visible side', () => {
		const t = overallTotals(items, TODAY);
		// 900 + 72/3 + 120/12 + 50 = 984 €, plus both transfers leaving the giro account.
		expect(t.expense).toBe(98400 + 20000 + 10000);
		// The transfer arriving on the savings account; the hidden account's side is not seen.
		expect(t.income).toBe(300000 + 20000);
		expect(t.net).toBe(191600);
		expect(t.quota).toBe(40);
		expect(t.running).toBe(7);
	});

	it('counts a transfer between two visible accounts on both sides', () => {
		const t = overallTotals(
			[
				item({
					kind: 'transfer',
					amount: 5000,
					targetAccountId: savings.id,
					targetAccount: savings
				})
			],
			TODAY
		);
		expect([t.expense, t.income, t.net]).toEqual([5000, 5000, 0]);
	});

	it('leaves transfers out when they do not count', () => {
		const t = overallTotals(items, TODAY, false);
		expect([t.expense, t.income]).toEqual([98400, 300000]);
		// The transfers still run.
		expect(t.running).toBe(7);
	});

	it('has no quota without income', () => {
		expect(overallTotals([item({})], TODAY).quota).toBeNull();
	});
});

describe('accountTotals', () => {
	it('shows each visible account with transfers on both sides', () => {
		const [g, s] = accountTotals(items, TODAY);
		expect(g).toMatchObject({
			id: 'g',
			income: 300000,
			// The transfers to the savings account and to the hidden account count as expenses.
			expense: 98400 + 30000,
			transferIn: 0,
			transferOut: 30000,
			net: 300000 - 98400 - 30000,
			// The archived item is left out, paused and ended ones count.
			count: 9
		});
		expect(s).toMatchObject({
			id: 's',
			income: 20000,
			expense: 0,
			transferIn: 20000,
			net: 20000,
			count: 1
		});
		expect(accountTotals(items, TODAY).map((a) => a.id)).toEqual(['g', 's']);
	});

	const card = { id: 'k', name: 'Kreditkarte', color: 'purple', level: 'edit' };
	const cardItems = [
		item({ amount: 1299, account: card, accountId: card.id }),
		item({ amount: 12000, interval: 'yearly', account: card, accountId: card.id }),
		item({ amount: 500, account: card, accountId: card.id, archivedAt: '2026-11-01' })
	];
	const visible = [
		{ id: 'g', name: 'Girokonto', color: 'blue', type: 'giro', settlementAccountId: null },
		{ id: 'k', name: 'Kreditkarte', color: 'purple', type: 'kreditkarte', settlementAccountId: 'g' }
	];

	it('debits a credit card from its settlement account', () => {
		const totals = accountTotals([items[1], ...cardItems], TODAY, visible);
		expect(totals.map((a) => a.id)).toEqual(['g']);
		expect(totals[0]).toMatchObject({
			expense: 90000 + 2299,
			cardOut: 2299,
			net: -92299,
			count: 1,
			cards: [{ id: 'k', name: 'Kreditkarte', color: 'purple', count: 2, amount: 2299 }]
		});
	});

	it('shows the settlement account even without items of its own', () => {
		const [g] = accountTotals(cardItems, TODAY, visible);
		expect(g).toMatchObject({ id: 'g', name: 'Girokonto', count: 0, expense: 2299, net: -2299 });
	});

	it('keeps the card on its own when the settlement account is not visible', () => {
		const totals = accountTotals(cardItems, TODAY, [visible[1]]);
		expect(totals.map((a) => [a.id, a.expense, a.cards.length])).toEqual([['k', 2299, 0]]);
	});
});

describe('accountTotals without transfers', () => {
	it('counts the transfers as items but not in the sums', () => {
		const [g, s] = accountTotals(items, TODAY, [], false);
		expect(g).toMatchObject({ expense: 98400, transferOut: 0, net: 300000 - 98400, count: 9 });
		expect(s).toMatchObject({ income: 0, transferIn: 0, count: 1 });
	});
});

describe('categoryTotals without transfers', () => {
	it('has no entry "Umbuchungen" and no income from transfers', () => {
		expect(categoryTotals(items, 'expense', TODAY, false).some((c) => c.transfer)).toBe(false);
		expect(categoryTotals(items, 'income', TODAY, false).map((c) => c.amount)).toEqual([300000]);
	});
});

describe('categoryTotals', () => {
	it('groups by main category with subcategories, transfers and without category last', () => {
		const c = categoryTotals(items, 'expense', TODAY);
		expect(c.map((x) => [x.name, x.amount, x.count, x.transfer ?? false])).toEqual([
			['Wohnen', 92400, 2, false],
			['Lebensmittel', 1000, 1, false],
			['Umbuchungen', 30000, 2, true],
			[null, 5000, 1, false]
		]);
		expect(c[0].subs).toEqual([
			{ name: 'allgemein', amount: 90000, count: 1 },
			{ name: 'Strom', amount: 2400, count: 1 }
		]);
		expect(c[0].color).toBe('orange');
		expect(c[3].color).toBe('gray');
	});

	it('shows income on its own, with transfers arriving', () => {
		expect(categoryTotals(items, 'income', TODAY).map((x) => [x.name, x.amount])).toEqual([
			['Gehalt', 300000],
			['Umbuchungen', 20000]
		]);
	});

	it('counts a transfer with a category in it on both sides', () => {
		const saving = { name: 'Sparen', color: 'yellow', parentName: null };
		const t = item({
			kind: 'transfer',
			amount: 5000,
			targetAccountId: savings.id,
			targetAccount: savings,
			category: saving
		});
		expect(categoryTotals([t], 'expense', TODAY)).toMatchObject([{ name: 'Sparen', amount: 5000 }]);
		expect(categoryTotals([t], 'income', TODAY)).toMatchObject([{ name: 'Sparen', amount: 5000 }]);
	});
});

describe('share', () => {
	it('rounds to whole per cent', () => {
		expect(share(1, 3)).toBe(33);
		expect(share(5, 0)).toBe(0);
	});
});
