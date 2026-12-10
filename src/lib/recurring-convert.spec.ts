import { describe, expect, it } from 'vitest';
import { planConversion, type ConvertBooking } from './recurring-convert';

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
