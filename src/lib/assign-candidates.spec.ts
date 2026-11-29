import { describe, expect, it } from 'vitest';
import { candidateFit, candidateTitle } from './assign-candidates';

const PAYPAL = 'PayPal Europe S.a.r.l. et Cie S.C.A';
const item = { name: 'Musik', counterparty: 'Tonstrom', aliases: ['klangwerk digital'] };

describe('candidateFit', () => {
	it('suggests bookings that name the item', () => {
		expect(
			candidateFit(item, [10_99], { amount: -12_99, counterparty: 'TONSTROM AB', purpose: null })
		).toBe('name');
		// A name learned from an earlier assignment.
		expect(
			candidateFit(item, [10_99], {
				amount: -5_00,
				counterparty: 'Klangwerk Digital 24.11.',
				purpose: null
			})
		).toBe('name');
	});

	it('reads the merchant of a PayPal purchase', () => {
		expect(
			candidateFit(item, [10_99], {
				amount: -12_99,
				counterparty: PAYPAL,
				purpose: 'PP.1.PP . TONSTROM AB, Ihr Einkauf bei TONSTROM AB'
			})
		).toBe('name');
		expect(
			candidateFit(item, [10_99], {
				amount: -12_99,
				counterparty: PAYPAL,
				purpose: 'PP.1.PP . Buchladen Muster, Ihr Einkauf bei Buchladen Muster'
			})
		).toBeNull();
	});

	it('suggests bookings with one of the amounts the item ever had', () => {
		const other = { counterparty: 'Unbekannt GmbH', purpose: null };
		expect(candidateFit(item, [9_99, 10_99], { ...other, amount: -9_99 })).toBe('amount');
		expect(candidateFit(item, [9_99, 10_99], { ...other, amount: -10_00 })).toBeNull();
	});
});

describe('candidateTitle', () => {
	it('names the merchant behind PayPal, otherwise payee or purpose', () => {
		expect(
			candidateTitle({
				counterparty: PAYPAL,
				purpose: 'PP.1.PP . TONSTROM AB, Ihr Einkauf bei TONSTROM AB'
			})
		).toBe('TONSTROM AB · PayPal');
		expect(candidateTitle({ counterparty: 'Bäckerei Muster', purpose: 'Brot' })).toBe(
			'Bäckerei Muster'
		);
		expect(candidateTitle({ counterparty: null, purpose: 'Bargeld' })).toBe('Bargeld');
		expect(candidateTitle({ counterparty: null, purpose: null })).toBe('Buchung');
	});
});
