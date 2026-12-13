import { describe, expect, it } from 'vitest';
import {
	canBecomeRecurring,
	canStartRecurring,
	isFirstPayment,
	recurringPrefill
} from './recurring-from-booking';

const booking = {
	accountId: 'a1',
	bookingDate: '2026-11-20',
	amount: -1299,
	counterparty: '  Zeitschrift   Beispiel Verlag ',
	purpose: 'Abo 4711',
	iban: 'DE02120300000000202051',
	mandateReference: 'MREF-1',
	creditorId: 'DE98ZZZ09999999999',
	categoryId: 'c1'
};

describe('canBecomeRecurring', () => {
	const base = { source: 'manual', recurringId: null, counterBookingId: null, amount: -100 };
	it('takes manual and imported payments without an item', () => {
		expect(canBecomeRecurring(base)).toBe(true);
		expect(canBecomeRecurring({ ...base, source: 'import' })).toBe(true);
	});
	it('not provisional, computed or internal bookings', () => {
		expect(canBecomeRecurring({ ...base, source: 'provisional' })).toBe(false);
		expect(canBecomeRecurring({ ...base, source: 'adjustment' })).toBe(false);
		expect(canBecomeRecurring({ ...base, recurringId: 'r1' })).toBe(false);
		expect(canBecomeRecurring({ ...base, counterBookingId: 'b2' })).toBe(false);
	});
});

describe('recurringPrefill', () => {
	it('takes name, amount, payee and direct debit data from the booking', () => {
		expect(recurringPrefill(booking)).toMatchObject({
			accountId: 'a1',
			kind: 'expense',
			name: 'Zeitschrift Beispiel Verlag',
			amount: '12,99',
			counterparty: 'Zeitschrift   Beispiel Verlag',
			iban: 'DE02120300000000202051',
			mandateReference: 'MREF-1',
			categoryId: 'c1',
			interval: 'monthly',
			startDate: '2026-11-20',
			paymentMethod: 'direct_debit'
		});
	});
	it('income and a booking without payee', () => {
		const p = recurringPrefill({
			...booking,
			amount: 250000,
			counterparty: null,
			mandateReference: null
		});
		expect(p).toMatchObject({
			kind: 'income',
			name: 'Abo 4711',
			amount: '2.500,00',
			paymentMethod: null
		});
	});
});

describe('recurringPrefill through PayPal', () => {
	it("makes the item the merchant's and leaves out what belongs to PayPal", () => {
		const p = recurringPrefill({
			...booking,
			counterparty: 'PayPal Europe S.a.r.l. et Cie S.C.A',
			purpose: 'PP.6789.PP . TONSTROM AB, Ihr Einkauf bei TONSTROM AB',
			iban: 'LU89751000135104200E',
			mandateReference: '4ABC2256EQ4EU',
			creditorId: 'LU96ZZZ0000000000000000058'
		});
		expect(p).toMatchObject({
			name: 'TONSTROM AB',
			counterparty: 'TONSTROM AB',
			iban: null,
			mandateReference: null,
			creditorId: null,
			// Still a direct debit.
			paymentMethod: 'direct_debit'
		});
	});
});

describe('isFirstPayment', () => {
	it('within ten days of the booking', () => {
		expect(isFirstPayment('2026-11-20', '2026-11-20')).toBe(true);
		expect(isFirstPayment('2026-11-20', '2026-11-15')).toBe(true);
		expect(isFirstPayment('2026-11-20', '2026-11-30')).toBe(true);
		expect(isFirstPayment('2026-11-20', '2026-12-20')).toBe(false);
		expect(isFirstPayment('2026-11-20', '2026-10-20')).toBe(false);
	});
});

describe('canStartRecurring', () => {
	const base = { source: 'manual', recurringId: null, counterBookingId: null, amount: -100 };
	const counter = {
		id: 'b2',
		accountId: 'a2',
		source: 'import',
		recurringId: null,
		counterparty: null,
		purpose: null
	};
	it('takes plain payments like canBecomeRecurring', () => {
		expect(canStartRecurring(base, null)).toBe(true);
		expect(canStartRecurring({ ...base, source: 'provisional' }, null)).toBe(false);
	});
	it('takes one side of a transfer whose other side belongs to no item', () => {
		const side = { ...base, counterBookingId: 'b2' };
		expect(canStartRecurring(side, counter)).toBe(true);
		expect(canStartRecurring({ ...side, source: 'import' }, counter)).toBe(true);
		expect(canStartRecurring(side, { ...counter, recurringId: 'r1' })).toBe(false);
		expect(canStartRecurring(side, { ...counter, source: 'provisional' })).toBe(false);
		expect(canStartRecurring({ ...side, recurringId: 'r1' }, counter)).toBe(false);
		// The other side could not be loaded.
		expect(canStartRecurring(side, null)).toBe(false);
	});
});

describe('recurringPrefill of a transfer', () => {
	const counter = {
		id: 'b2',
		accountId: 'a2',
		source: 'manual',
		recurringId: null,
		counterparty: null,
		purpose: null
	};
	it('runs from the paying to the receiving account, without payee data', () => {
		expect(recurringPrefill({ ...booking, counterparty: 'Sparen' }, counter)).toMatchObject({
			accountId: 'a1',
			kind: 'transfer',
			targetAccountId: 'a2',
			name: 'Sparen',
			amount: '12,99',
			counterparty: null,
			iban: null,
			mandateReference: null,
			creditorId: null,
			categoryId: 'c1',
			paymentMethod: 'standing_order',
			startDate: '2026-11-20'
		});
	});
	it('from the receiving side the other account pays', () => {
		const v = recurringPrefill(
			{ ...booking, amount: 5000, counterparty: null, purpose: null },
			counter
		);
		expect(v).toMatchObject({ accountId: 'a2', targetAccountId: 'a1', name: 'Umbuchung' });
	});
	it('takes the name from the paying side, not an account name of a counter booking', () => {
		const names = { a1: 'Sparbuch', a2: 'Girokonto' };
		// Opened at the receiving side: its counterparty is the app's account name.
		const v = recurringPrefill(
			{ ...booking, amount: 5000, counterparty: 'Girokonto', purpose: null },
			{ ...counter, counterparty: 'Sparplan Kinder' },
			names
		);
		expect(v.name).toBe('Sparplan Kinder');
		const plain = recurringPrefill(
			{ ...booking, counterparty: 'Sparbuch', purpose: null },
			counter,
			names
		);
		expect(plain.name).toBe('Umbuchung auf Girokonto');
	});
});
