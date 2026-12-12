import { describe, expect, it } from 'vitest';
import {
	averageIncrease,
	ratio,
	regularIncomeByMonth,
	savedByMonth,
	compareCategories,
	comparisonPeriods,
	dayHeat,
	expensesByCategory,
	fixedCostsByMonth,
	heatLevel,
	inOutByMonth,
	itemSides,
	monthRange,
	monthsBack,
	priceChanges,
	savingsRate,
	yearCalendar,
	type FixedItem,
	type ReportBooking
} from './reports';

const cats = [
	{ id: 'food', name: 'Lebensmittel', color: 'green', parentId: null },
	{ id: 'super', name: 'Supermarkt', color: null, parentId: 'food' },
	{ id: 'home', name: 'Wohnen', color: 'orange', parentId: null }
];

function b(over: Partial<ReportBooking>): ReportBooking {
	return {
		id: 'x',
		bookingDate: '2026-03-10',
		amount: -10_00,
		categoryId: null,
		parts: [],
		transfer: false,
		settlement: false,
		label: 'x',
		...over
	};
}

describe('months', () => {
	it('ranges and lists of months', () => {
		expect(monthRange('2026-02')).toEqual({ from: '2026-02-01', to: '2026-02-28' });
		expect(monthsBack('2026-02', 3)).toEqual(['2025-12', '2026-01', '2026-02']);
	});
});

describe('expensesByCategory', () => {
	it('groups subcategories under their main category; splits count by part', () => {
		const result = expensesByCategory(
			[
				b({ amount: -50_00, categoryId: 'super' }),
				b({ amount: -20_00, categoryId: 'food' }),
				b({
					amount: -100_00,
					categoryId: 'home',
					parts: [{ amount: -30_00, categoryId: 'super' }]
				}),
				b({ amount: 5_00, categoryId: 'super' }),
				// Transfers count where they leave; arriving they are no refund.
				b({ amount: -40_00, categoryId: 'home', transfer: true }),
				b({ amount: 40_00, categoryId: 'home', transfer: true }),
				// A card settlement is no expense (the card's purchases are).
				b({ amount: -999_00, categoryId: 'home', settlement: true }),
				b({ amount: -7_00 })
			],
			cats
		);
		expect(result.map((r) => [r.name, r.amount])).toEqual([
			['Wohnen', 110_00],
			['Lebensmittel', 95_00],
			['Ohne Kategorie', 7_00]
		]);
		expect(result[1].children).toEqual([{ id: 'super', name: 'Supermarkt', amount: 75_00 }]);
	});
});

describe('income and expenses', () => {
	it('per month, transfers on both sides, without card settlements', () => {
		expect(
			inOutByMonth(
				[
					b({ bookingDate: '2026-01-05', amount: 2_000_00 }),
					b({ bookingDate: '2026-01-06', amount: -500_00 }),
					// Giro → savings: an expense on one account and income on the other.
					b({ bookingDate: '2026-01-07', amount: -200_00, transfer: true }),
					b({ bookingDate: '2026-01-07', amount: 200_00, transfer: true }),
					b({ bookingDate: '2026-01-08', amount: -300_00, settlement: true }),
					b({ bookingDate: '2026-02-01', amount: -100_00 })
				],
				['2026-01', '2026-02']
			)
		).toEqual([
			{ month: '2026-01', income: 2_200_00, expenses: 700_00 },
			{ month: '2026-02', income: 0, expenses: 100_00 }
		]);
		expect(savingsRate(2_000_00, 500_00)).toBe(0.75);
		expect(savingsRate(0, 10)).toBeNull();
	});
});

const base: FixedItem = {
	id: 'i',
	name: 'Item',
	kind: 'expense',
	categoryId: 'home',
	interval: 'monthly',
	customEvery: null,
	customUnit: null,
	startDate: '2026-01-15',
	endDate: null,
	amounts: [{ amount: 800_00, validFrom: '2026-01-15' }]
};

describe('fixedCostsByMonth', () => {
	it('monthly equivalents with the amount valid at the end of the month', () => {
		const items: FixedItem[] = [
			{ ...base, amounts: [...base.amounts, { amount: 850_00, validFrom: '2026-03-01' }] },
			{
				...base,
				id: 'ins',
				interval: 'yearly',
				categoryId: null,
				amounts: [{ amount: 120_00, validFrom: '2026-01-15' }]
			},
			{ ...base, id: 'once', interval: 'once' },
			{ ...base, id: 'salary', kind: 'income' }
		];
		const r = fixedCostsByMonth(items, ['2025-12', '2026-02', '2026-03']);
		expect(r.map((m) => m.amount)).toEqual([0, 810_00, 860_00]);
		expect(r[2].byCategory.get('home')).toBe(850_00);
	});
});

describe('itemSides', () => {
	type Sided = FixedItem & { accountId: string; targetAccountId: string | null };
	const item = (over: Partial<Sided>): Sided => ({
		...base,
		accountId: 'giro',
		targetAccountId: null,
		...over
	});
	const items = [
		item({ id: 'rent' }),
		item({ id: 'other', accountId: 'elsewhere' }),
		item({ id: 'save', kind: 'transfer', targetAccountId: 'savings', categoryId: 'save' })
	];

	it('makes a transfer an expense where it leaves and income where it arrives', () => {
		const sides = (ids: string[]) =>
			itemSides(items, new Set(ids)).map((i) => [i.id, i.kind, i.transfer ?? false]);
		expect(sides(['giro'])).toEqual([
			['rent', 'expense', false],
			['save', 'expense', true]
		]);
		expect(sides(['savings'])).toEqual([['save', 'income', true]]);
		// Both accounts: both sides count, they do not cancel out.
		expect(sides(['giro', 'savings'])).toEqual([
			['rent', 'expense', false],
			['save', 'expense', true],
			['save', 'income', true]
		]);
	});

	it('counts a transfer in the fixed costs and the regular income of its accounts', () => {
		const giro = itemSides(items, new Set(['giro']));
		expect(fixedCostsByMonth(giro, ['2026-02'])[0].byCategory.get('save')).toBe(800_00);
		expect(regularIncomeByMonth(itemSides(items, new Set(['savings'])), ['2026-02'])).toEqual([
			800_00
		]);
	});
});

describe('priceChanges', () => {
	it('total and yearly change, only past amounts', () => {
		const r = priceChanges(
			[
				{
					id: 'a',
					name: 'Strom',
					amounts: [
						{ amount: 100_00, validFrom: '2024-01-01' },
						{ amount: 121_00, validFrom: '2026-01-01' },
						{ amount: 200_00, validFrom: '2027-01-01' }
					]
				},
				{ id: 'b', name: 'Gleich', amounts: [{ amount: 5, validFrom: '2025-01-01' }] }
			],
			'2026-06-01'
		);
		expect(r).toHaveLength(1);
		expect(r[0].change).toBeCloseTo(0.21);
		expect(r[0].perYear).toBeCloseTo(0.1, 2);
	});
});

describe('calendar', () => {
	it('due payments per month with the largest ones', () => {
		const items: FixedItem[] = [
			{ ...base, amounts: [{ amount: 10_00, validFrom: '2026-01-15' }] },
			{
				...base,
				id: 'ins',
				name: 'Versicherung',
				interval: 'yearly',
				startDate: '2026-03-02',
				amounts: [{ amount: 300_00, validFrom: '2026-03-02' }]
			},
			{
				...base,
				id: 'sal',
				name: 'Lohn',
				kind: 'income',
				amounts: [{ amount: 2_000_00, validFrom: '2026-01-15' }]
			}
		];
		const cal = yearCalendar(items, 2026);
		expect(cal[2]).toMatchObject({ month: '2026-03', expenses: 310_00, income: 2_000_00 });
		expect(cal[2].top[0]).toMatchObject({ name: 'Versicherung', amount: 300_00 });
	});

	it('day heat: bookings until today, planned payments after', () => {
		const days = dayHeat(
			'2026-03',
			[
				b({ bookingDate: '2026-03-10', amount: -40_00, label: 'Markt' }),
				b({ bookingDate: '2026-03-10', amount: 9_00 })
			],
			[{ ...base, startDate: '2026-01-20', amounts: [{ amount: 15_00, validFrom: '2026-01-20' }] }],
			'2026-03-12'
		);
		expect(days).toHaveLength(31);
		expect(days[9]).toMatchObject({ date: '2026-03-10', amount: 40_00, planned: false });
		expect(days[19]).toMatchObject({ date: '2026-03-20', amount: 15_00, planned: true });
		expect(heatLevel(40_00, 40_00)).toBe(4);
		expect(heatLevel(5_00, 40_00)).toBe(1);
		expect(heatLevel(0, 40_00)).toBe(0);
	});
});

describe('year comparison', () => {
	it('running year to date against the same span last year; past years in full', () => {
		expect(comparisonPeriods(2026, '2026-11-25')).toEqual({
			now: { from: '2026-01-01', to: '2026-11-25' },
			before: { from: '2025-01-01', to: '2025-11-25' },
			partial: true
		});
		expect(comparisonPeriods(2028, '2028-02-29').before.to).toBe('2027-02-28');
		expect(comparisonPeriods(2024, '2026-11-25')).toMatchObject({
			now: { from: '2024-01-01', to: '2024-12-31' },
			partial: false
		});
	});

	it('categories side by side with difference and change', () => {
		const rows = compareCategories(
			[
				{ id: 'food', name: 'Lebensmittel', color: 'green', amount: 120_00, children: [] },
				{ id: 'new', name: 'Neu', color: 'blue', amount: 10_00, children: [] }
			],
			[
				{ id: 'food', name: 'Lebensmittel', color: 'green', amount: 100_00, children: [] },
				{ id: 'gone', name: 'Weg', color: 'red', amount: 50_00, children: [] }
			]
		);
		expect(rows.map((r) => [r.name, r.now, r.before, r.diff])).toEqual([
			['Lebensmittel', 120_00, 100_00, 20_00],
			['Weg', 0, 50_00, -50_00],
			['Neu', 10_00, 0, 10_00]
		]);
		expect(rows[0].ratio).toBeCloseTo(0.2);
		expect(rows[2].ratio).toBeNull();
	});
});

describe('metrics', () => {
	it('regular income, savings per month, ratios and the mean price change', () => {
		const salary: FixedItem = {
			...base,
			id: 's',
			kind: 'income',
			amounts: [{ amount: 3_000_00, validFrom: '2026-01-15' }]
		};
		expect(regularIncomeByMonth([salary, base], ['2025-12', '2026-02'])).toEqual([0, 3_000_00]);
		expect(
			savedByMonth(
				[
					b({ bookingDate: '2026-02-01', amount: 200_00, transfer: true }),
					b({ bookingDate: '2026-02-20', amount: -50_00, transfer: true }),
					b({ bookingDate: '2026-02-28', amount: 3_00 })
				],
				['2026-01', '2026-02']
			)
		).toEqual([0, 150_00]);
		expect(ratio(810_00, 3_000_00)).toBeCloseTo(0.27);
		expect(ratio(1, 0)).toBeNull();
		expect(
			averageIncrease([
				{ perYear: 0.1 } as never,
				{ perYear: 0.3 } as never,
				{ perYear: null } as never
			])
		).toBeCloseTo(0.2);
		expect(averageIncrease([])).toBeNull();
	});
});
