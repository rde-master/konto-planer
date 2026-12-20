import { describe, expect, it } from 'vitest';
import { onItemSide, planConversion, type ConvertBooking } from './recurring-convert';

const GIRO = 'giro';
const SAVINGS = 'savings';
const OTHER = 'other';
const prov = (id: string, accountId: string): ConvertBooking => ({
	id,
	accountId,
	source: 'provisional'
});
const real = (id: string, accountId: string): ConvertBooking => ({
	id,
	accountId,
	source: 'import'
});

describe('planConversion: expense or income becomes a transfer', () => {
	it('keeps the provisional booking and adds the receiving side', () => {
		const plan = planConversion(
			{ status: 'provisional', bookingId: 'a', targetBookingId: null },
			[prov('a', GIRO)],
			GIRO,
			SAVINGS
		);
		expect(plan).toEqual({
			bookingId: 'a',
			targetBookingId: null,
			remove: [],
			release: [],
			createSource: false,
			createTarget: true
		});
	});

	it('takes an income on the receiving account as the receiving side', () => {
		// Income on the savings account, now a transfer from the giro account to it.
		const plan = planConversion(
			{ status: 'booked', bookingId: 'b', targetBookingId: null },
			[real('b', SAVINGS)],
			GIRO,
			SAVINGS
		);
		expect(plan.bookingId).toBeNull();
		expect(plan.targetBookingId).toBe('b');
		// Paid in the past: nothing is created for it.
		expect(plan.createSource).toBe(false);
		expect(plan.createTarget).toBe(false);
	});

	it('moves a provisional income booking to the receiving side and books the paying one anew', () => {
		const plan = planConversion(
			{ status: 'provisional', bookingId: 'b', targetBookingId: null },
			[prov('b', SAVINGS)],
			GIRO,
			SAVINGS
		);
		expect(plan).toMatchObject({ bookingId: null, targetBookingId: 'b', createSource: true });
		expect(plan.createTarget).toBe(false);
	});
});

describe('planConversion: a transfer becomes an expense or income', () => {
	it('deletes the provisional receiving side', () => {
		const plan = planConversion(
			{ status: 'provisional', bookingId: 'a', targetBookingId: 't' },
			[prov('a', GIRO), prov('t', SAVINGS)],
			GIRO,
			null
		);
		expect(plan).toEqual({
			bookingId: 'a',
			targetBookingId: null,
			remove: ['t'],
			release: [],
			createSource: false,
			createTarget: false
		});
	});

	it('keeps the side on the new account and releases a real booking elsewhere', () => {
		// Transfer giro → savings, paid; now an income on the savings account.
		const plan = planConversion(
			{ status: 'booked', bookingId: 'a', targetBookingId: 't' },
			[real('a', GIRO), real('t', SAVINGS)],
			SAVINGS,
			null
		);
		expect(plan).toMatchObject({
			bookingId: 't',
			targetBookingId: null,
			release: ['a'],
			remove: []
		});
	});

	it('moves the provisional paying booking to a new account', () => {
		const plan = planConversion(
			{ status: 'provisional', bookingId: 'a', targetBookingId: 't' },
			[prov('a', GIRO), prov('t', SAVINGS)],
			OTHER,
			null
		);
		expect(plan).toMatchObject({ bookingId: 'a', remove: ['t'], createSource: false });
	});

	it('leaves skipped due items without bookings alone', () => {
		const plan = planConversion(
			{ status: 'skipped', bookingId: null, targetBookingId: null },
			[],
			GIRO,
			SAVINGS
		);
		expect(plan).toMatchObject({
			createSource: false,
			createTarget: false,
			remove: [],
			release: []
		});
	});
});

describe('planConversion: the direction of real bookings', () => {
	it('never takes a debit on the receiving account as the receiving side', () => {
		// An expense of the house account becomes a transfer from the giro account to it.
		const plan = planConversion(
			{ status: 'booked', bookingId: 'debit', targetBookingId: null },
			[{ id: 'debit', accountId: SAVINGS, source: 'import', amount: -70000 }],
			GIRO,
			SAVINGS
		);
		expect(plan).toMatchObject({ bookingId: null, targetBookingId: null, release: ['debit'] });
	});

	it('keeps a credit on the receiving account and a debit on the paying one', () => {
		const plan = planConversion(
			{ status: 'booked', bookingId: 'out', targetBookingId: 'in' },
			[
				{ id: 'out', accountId: GIRO, source: 'import', amount: -70000 },
				{ id: 'in', accountId: SAVINGS, source: 'import', amount: 70000 }
			],
			GIRO,
			SAVINGS
		);
		expect(plan).toMatchObject({ bookingId: 'out', targetBookingId: 'in', release: [] });
	});

	it('an income keeps its credit', () => {
		const plan = planConversion(
			{ status: 'booked', bookingId: 'in', targetBookingId: null },
			[{ id: 'in', accountId: GIRO, source: 'import', amount: 5000 }],
			GIRO,
			null,
			true
		);
		expect(plan).toMatchObject({ bookingId: 'in', release: [] });
	});
});

describe('onItemSide', () => {
	const transfer = { kind: 'transfer', accountId: GIRO, targetAccountId: SAVINGS };
	it('a transfer: debits on the paying, credits on the receiving account only', () => {
		expect(onItemSide({ accountId: GIRO, amount: -100 }, transfer)).toBe(true);
		expect(onItemSide({ accountId: SAVINGS, amount: 100 }, transfer)).toBe(true);
		expect(onItemSide({ accountId: SAVINGS, amount: -100 }, transfer)).toBe(false);
		expect(onItemSide({ accountId: GIRO, amount: 100 }, transfer)).toBe(false);
		expect(onItemSide({ accountId: OTHER, amount: 100 }, transfer)).toBe(false);
	});
	it('an expense or income on its account in its direction', () => {
		const expense = { kind: 'expense', accountId: GIRO, targetAccountId: null };
		expect(onItemSide({ accountId: GIRO, amount: -100 }, expense)).toBe(true);
		expect(onItemSide({ accountId: GIRO, amount: 100 }, { ...expense, kind: 'income' })).toBe(true);
	});
});
