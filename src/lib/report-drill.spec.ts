import { describe, expect, it } from 'vitest';
import { drillEntries, parseDrillFilter, parseDrillRange, type DrillBooking } from './report-drill';

const FOOD = '00000000-0000-4000-8000-000000000001';
const BAKERY = '00000000-0000-4000-8000-000000000002';
const HOME = '00000000-0000-4000-8000-000000000003';
const categories = [
	{ id: FOOD, name: 'Lebensmittel', color: 'green', parentId: null },
	{ id: BAKERY, name: 'Bäcker', color: null, parentId: FOOD },
	{ id: HOME, name: 'Wohnen', color: 'orange', parentId: null }
];

let n = 0;
function b(p: Partial<DrillBooking>): DrillBooking {
	return {
		id: `b${++n}`,
		bookingDate: '2026-12-01',
		amount: -1000,
		categoryId: null,
		parts: [],
		transfer: false,
		settlement: false,
		label: 'x',
		counterparty: 'Laden',
		purpose: null,
		altName: null,
		accountName: 'Girokonto',
		...p
	};
}

const rows = [
	b({ id: 'market', amount: -5000, categoryId: FOOD, bookingDate: '2026-12-03' }),
	b({ id: 'bread', amount: -450, categoryId: BAKERY, counterparty: 'Bäckerei' }),
	b({
		id: 'split',
		amount: -10000,
		categoryId: HOME,
		parts: [{ amount: -3000, categoryId: FOOD }],
		bookingDate: '2026-12-05'
	}),
	b({ id: 'refund', amount: 800, categoryId: FOOD, bookingDate: '2026-12-02' }),
	b({ id: 'none', amount: -700 }),
	b({ id: 'salary', amount: 300000, counterparty: 'Arbeitgeber' }),
	b({ id: 'saving', amount: -20000, categoryId: FOOD, transfer: true }),
	b({ id: 'arrived', amount: 20000, categoryId: FOOD, transfer: true }),
	b({ id: 'card', amount: -30000, settlement: true }),
	b({ id: 'alt', amount: -1500, categoryId: HOME, altName: 'Miete', counterparty: 'Vermieter' })
];

describe('drillEntries', () => {
	it('lists a main category with its subcategories, parts, refunds and transfers out, newest first', () => {
		const r = drillEntries(rows, categories, { kind: 'category', categoryId: FOOD }, false);
		// An arriving transfer is income, no refund; a card settlement never counts.
		expect(r.entries.map((e) => [e.id, e.amount, e.whole])).toEqual([
			['split', -3000, -10000],
			['market', -5000, null],
			['refund', 800, null],
			['saving', -20000, null],
			['bread', -450, null]
		]);
		expect(r.total).toBe(-3000 - 5000 + 800 - 20000 - 450);
		expect(r.more).toBe(0);
	});

	it('lists a subcategory alone', () => {
		const r = drillEntries(rows, categories, { kind: 'category', categoryId: BAKERY }, false);
		expect(r.entries.map((e) => [e.id, e.title, e.account])).toEqual([
			['bread', 'Bäckerei', 'Girokonto']
		]);
	});

	it('lists bookings without category and the rest of a split booking', () => {
		const none = drillEntries(rows, categories, { kind: 'category', categoryId: null }, false);
		expect(none.entries.map((e) => e.id).sort()).toEqual(['none', 'salary']);
		const home = drillEntries(rows, categories, { kind: 'category', categoryId: HOME }, true);
		expect(home.entries.map((e) => [e.id, e.amount, e.title])).toEqual([
			['split', -7000, 'Laden'],
			['alt', -1500, 'Miete']
		]);
	});

	it('lists income or expenses of a period with transfers, without card settlements', () => {
		const out = drillEntries(rows, categories, { kind: 'flow', direction: 'out' }, false);
		expect(out.entries.map((e) => e.id)).toContain('saving');
		expect(out.entries.map((e) => e.id)).not.toContain('card');
		expect(out.total).toBe(-5000 - 450 - 10000 - 700 - 1500 - 20000);
		const income = drillEntries(rows, categories, { kind: 'flow', direction: 'in' }, false);
		expect(income.entries.map((e) => e.id)).toEqual(['refund', 'arrived', 'salary']);
	});

	it('cuts the list but sums everything', () => {
		const r = drillEntries(rows, categories, { kind: 'flow', direction: 'out' }, false, 2);
		expect(r.entries).toHaveLength(2);
		expect(r.more).toBe(4);
		expect(r.total).toBe(-37650);
	});
});

describe('parseDrillFilter and parseDrillRange', () => {
	it('reads category, direction and period', () => {
		const p = (q: string) => new URLSearchParams(q);
		expect(parseDrillFilter(p(`kategorie=${FOOD}`))).toEqual({
			kind: 'category',
			categoryId: FOOD
		});
		expect(parseDrillFilter(p('kategorie=ohne'))).toEqual({ kind: 'category', categoryId: null });
		expect(parseDrillFilter(p('richtung=in'))).toEqual({ kind: 'flow', direction: 'in' });
		expect(parseDrillFilter(p('kategorie=x'))).toBeNull();
		expect(parseDrillRange(p('von=2026-01-01&bis=2026-12-31'))).toEqual({
			from: '2026-01-01',
			to: '2026-12-31'
		});
		expect(parseDrillRange(p('von=2026-12-31&bis=2026-01-01'))).toBeNull();
		expect(parseDrillRange(p('von=2026-02-30&bis=2026-03-01'))).toBeNull();
		expect(parseDrillRange(p('von=2020-01-01&bis=2026-01-01'))).toBeNull();
	});
});
