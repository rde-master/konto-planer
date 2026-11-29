import { describe, expect, it } from 'vitest';
import { effectivePayee, paymentService, serviceMerchant } from './payment-service';

const PAYPAL = 'PayPal Europe S.a.r.l. et Cie S.C.A';

describe('paymentService', () => {
	it('knows PayPal by its name, however the bank writes it', () => {
		expect(paymentService(PAYPAL)).toBe('PayPal');
		expect(paymentService('PAYPAL (EUROPE) S.A.R.L.')).toBe('PayPal');
		expect(paymentService('PAYPAL *NETFLIX')).toBe('PayPal');
		expect(paymentService('Stadtwerke Musterstadt')).toBeNull();
		expect(paymentService(null)).toBeNull();
	});
});

describe('serviceMerchant', () => {
	it('reads the merchant from the purpose of a PayPal debit', () => {
		expect(
			serviceMerchant({
				counterparty: PAYPAL,
				purpose: 'PP.6789.PP . SPOTIFY, Ihr Einkauf bei SPOTIFY'
			})
		).toBe('SPOTIFY');
		expect(
			serviceMerchant({
				counterparty: PAYPAL,
				purpose: '1041234567890/PP.6789.PP/. NETFLIX.COM, Ihr Einkauf bei NETFLIX.COM'
			})
		).toBe('NETFLIX.COM');
		expect(
			serviceMerchant({ counterparty: PAYPAL, purpose: 'Ihr Einkauf bei Buchladen Muster' })
		).toBe('Buchladen Muster');
	});

	it('takes the full name when the bank cut the purpose at the end', () => {
		expect(
			serviceMerchant({
				counterparty: PAYPAL,
				purpose: 'PP.6789.PP . Musterverlag Zeitschriften GmbH, Ihr Einkauf bei Musterverlag Zeit'
			})
		).toBe('Musterverlag Zeitschriften GmbH');
		expect(
			serviceMerchant({ counterparty: PAYPAL, purpose: 'PP.6789.PP . SPOTIFY, Ihr Einkauf bei' })
		).toBe('SPOTIFY');
	});

	it('leaves out what banks append to the purpose', () => {
		expect(
			serviceMerchant({
				counterparty: PAYPAL,
				purpose: 'PP.6789.PP . SPOTIFY, Ihr Einkauf bei SPOTIFY EREF: 100123 MREF: 4ABC'
			})
		).toBe('SPOTIFY');
	});

	it('reads the merchant behind the star on card statements', () => {
		expect(serviceMerchant({ counterparty: 'PAYPAL *NETFLIX', purpose: null })).toBe('NETFLIX');
	});

	it('is null without a payment service or without a readable merchant', () => {
		expect(
			serviceMerchant({ counterparty: 'Spotify AB', purpose: 'Ihr Einkauf bei SPOTIFY' })
		).toBeNull();
		expect(serviceMerchant({ counterparty: PAYPAL, purpose: 'Guthaben aufladen' })).toBeNull();
		expect(
			serviceMerchant({ counterparty: PAYPAL, purpose: 'PP.6789.PP . , Ihr Einkauf bei' })
		).toBeNull();
		expect(serviceMerchant({ counterparty: PAYPAL })).toBeNull();
	});
});

describe('effectivePayee', () => {
	it('names the merchant for a payment service and the payee otherwise', () => {
		const row = { counterparty: PAYPAL, purpose: 'PP.1.PP . SPOTIFY, Ihr Einkauf bei SPOTIFY' };
		expect(effectivePayee(row)).toBe('SPOTIFY');
		expect(effectivePayee({ counterparty: 'Bäckerei Muster', purpose: 'Brot' })).toBe(
			'Bäckerei Muster'
		);
		expect(effectivePayee({ counterparty: PAYPAL, purpose: 'Guthaben' })).toBe(PAYPAL);
	});
});
