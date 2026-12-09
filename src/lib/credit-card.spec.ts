import { describe, expect, it } from 'vitest';
import {
	balanceChanged,
	cardCorrectable,
	dayIn,
	debitDateFor,
	pendingSettlements,
	settlementState,
	statementDates,
	validateSettlement
} from './credit-card';

describe('dates', () => {
	it('clamps missing days to the end of the month', () => {
		expect(dayIn(2027, 2, 31)).toBe('2027-02-28');
		expect(dayIn(2026, 13, 5)).toBe('2027-01-05');
	});
	it('lists statement dates', () => {
		expect(statementDates(20, '2026-11-01', '2027-01-31')).toEqual([
			'2026-11-20',
			'2026-12-20',
			'2027-01-20'
		]);
		expect(statementDates(31, '2027-02-01', '2027-03-31')).toEqual(['2027-02-28', '2027-03-31']);
	});
	it('debits in the same or the next month, on a bank day', () => {
		// 2026-11-28 is a Saturday → Monday.
		expect(debitDateFor('2026-11-20', 28)).toBe('2026-11-30');
		expect(debitDateFor('2026-11-20', 5)).toBe('2026-12-07');
		// Christmas: 25/26 December are TARGET holidays.
		expect(debitDateFor('2026-12-20', 25)).toBe('2026-12-28');
	});
});

describe('pendingSettlements', () => {
	const card = { statementDay: 20, debitDay: 28, openingDate: '2026-10-01', openingBalance: 0 };

	it('settles the statement balance and carries it forward', () => {
		const events = [
			{ date: '2026-10-05', amount: -10_000 },
			{ date: '2026-10-25', amount: -3_000 },
			{ date: '2026-11-10', amount: -2_000 }
		];
		expect(pendingSettlements(card, events, new Set(), '2026-11-30')).toEqual([
			{ statementDate: '2026-10-20', debitDate: '2026-10-28', amount: 10_000 },
			{ statementDate: '2026-11-20', debitDate: '2026-11-30', amount: 5_000 }
		]);
	});

	it('skips stored settlements whose bookings are among the events', () => {
		const events = [
			{ date: '2026-10-05', amount: -10_000 },
			{ date: '2026-10-28', amount: 10_000 },
			{ date: '2026-11-10', amount: -2_000 }
		];
		expect(pendingSettlements(card, events, new Set(['2026-10-20']), '2026-11-30')).toEqual([
			{ statementDate: '2026-11-20', debitDate: '2026-11-30', amount: 2_000 }
		]);
	});

	it('a credit balance is not debited', () => {
		const events = [{ date: '2026-10-05', amount: 5_000 }];
		expect(pendingSettlements(card, events, new Set(), '2026-10-31')).toEqual([
			{ statementDate: '2026-10-20', debitDate: '2026-10-28', amount: 0 }
		]);
	});

	it('counts the opening balance', () => {
		expect(
			pendingSettlements({ ...card, openingBalance: -4_000 }, [], new Set(), '2026-10-31')
		).toEqual([{ statementDate: '2026-10-20', debitDate: '2026-10-28', amount: 4_000 }]);
	});

	it('a statement deleted by hand leaves its balance to the next one', () => {
		// Stored, but without bookings among the events: nothing was paid.
		const events = [
			{ date: '2026-10-05', amount: -10_000 },
			{ date: '2026-11-10', amount: -2_000 }
		];
		expect(pendingSettlements(card, events, new Set(['2026-10-20']), '2026-11-30')).toEqual([
			{ statementDate: '2026-11-20', debitDate: '2026-11-30', amount: 12_000 }
		]);
	});

	it('a statement corrected by hand leaves the rest to the next one', () => {
		const events = [
			{ date: '2026-10-05', amount: -10_000 },
			{ date: '2026-10-28', amount: 9_500 }
		];
		expect(pendingSettlements(card, events, new Set(['2026-10-20']), '2026-11-30')).toEqual([
			{ statementDate: '2026-11-20', debitDate: '2026-11-30', amount: 500 }
		]);
	});
});

describe('cardCorrectable', () => {
	it('only rows of a statement on a credit card', () => {
		expect(cardCorrectable('kreditkarte', 'import')).toBe(true);
		expect(cardCorrectable('giro', 'import')).toBe(false);
		expect(cardCorrectable('sparbuch', 'import')).toBe(false);
		expect(cardCorrectable('kreditkarte', 'settlement')).toBe(false);
		expect(cardCorrectable('kreditkarte', 'provisional')).toBe(false);
	});
});

describe('balanceChanged', () => {
	const b = { amount: -1_250, bookingDate: '2026-11-03' };
	it('is true for another amount or day only', () => {
		expect(balanceChanged(b, { ...b })).toBe(false);
		expect(balanceChanged(b, { ...b, amount: -1_300 })).toBe(true);
		expect(balanceChanged(b, { ...b, bookingDate: '2026-11-04' })).toBe(true);
	});
});

describe('validateSettlement', () => {
	const ctx = { statementDate: '2026-10-20', today: '2026-11-05' };
	it('takes the amount and day of the bank', () => {
		expect(validateSettlement({ amount: 41_230, debitDate: '2026-10-29' }, ctx)).toEqual({
			values: { amount: 41_230, debitDate: '2026-10-29' }
		});
	});
	it('needs an amount above zero', () => {
		expect(
			validateSettlement({ amount: null, debitDate: '2026-10-29' }, ctx).errors
		).toHaveProperty('amount');
		expect(validateSettlement({ amount: 0, debitDate: '2026-10-29' }, ctx).errors).toHaveProperty(
			'amount'
		);
	});
	it('refuses a day before the statement, in the future or none', () => {
		for (const debitDate of ['2026-10-19', '2026-11-06', '', '29.10.2026'])
			expect(validateSettlement({ amount: 100, debitDate }, ctx).errors).toHaveProperty(
				'debitDate'
			);
	});
});

describe('settlementState', () => {
	const s = { amount: 10_000, amountSet: false, computedSides: 2, bankSides: 0 };
	it('tells computed, corrected, deleted and booked by the bank apart', () => {
		expect(settlementState(s)).toBe('computed');
		expect(settlementState({ ...s, amountSet: true })).toBe('set');
		expect(settlementState({ ...s, amountSet: true, amount: 0, computedSides: 0 })).toBe('deleted');
		expect(settlementState({ ...s, computedSides: 1, bankSides: 1 })).toBe('imported');
		expect(settlementState({ ...s, computedSides: 0, bankSides: 2 })).toBe('imported');
		expect(settlementState({ ...s, amount: 0, computedSides: 0 })).toBe('none');
	});
	it("a corrected side next to the bank's stays corrected; deleted, the bank's remains", () => {
		expect(settlementState({ ...s, amountSet: true, computedSides: 1, bankSides: 1 })).toBe('set');
		expect(settlementState({ ...s, amountSet: true, computedSides: 0, bankSides: 1 })).toBe(
			'imported'
		);
	});
});
