import { describe, expect, it } from 'vitest';
import {
	arrangeCandidates,
	assignQuery,
	candidateFit,
	candidateTitle,
	isAssignFiltered,
	parseAssignFilter,
	selectionSum
} from './assign-candidates';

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

describe('assign filter', () => {
	const params = (s: string) => new URLSearchParams(s);

	it('reads the address and falls back to the defaults', () => {
		expect(parseAssignFilter(params(''))).toEqual({
			q: '',
			account: null,
			from: null,
			to: null,
			show: 'alle',
			sort: 'passend'
		});
		const f = parseAssignFilter(
			params(
				'q=%20Miete%20&konto=0b0c1d2e-3f40-4152-8a63-748596a7b8c9&von=2026-12-01&bis=2026-01-01&zeigen=weitere&sortierung=betrag'
			)
		);
		expect(f).toEqual({
			q: 'Miete',
			account: '0b0c1d2e-3f40-4152-8a63-748596a7b8c9',
			// Swapped: from is never after to.
			from: '2026-01-01',
			to: '2026-12-01',
			show: 'weitere',
			sort: 'betrag'
		});
		expect(
			parseAssignFilter(params('konto=x&von=2026-13-45&zeigen=nie&sortierung=zufall'))
		).toMatchObject({ account: null, from: null, show: 'alle', sort: 'passend' });
	});

	it('writes only what differs from the default', () => {
		expect(assignQuery(parseAssignFilter(params('')))).toBe('');
		const f = parseAssignFilter(
			params('q=Strom&zeigen=passend&sortierung=aelteste&von=2026-01-01')
		);
		expect(assignQuery(f)).toBe('?q=Strom&von=2026-01-01&zeigen=passend&sortierung=aelteste');
		expect(isAssignFiltered(f)).toBe(true);
		expect(isAssignFiltered(parseAssignFilter(params('sortierung=betrag')))).toBe(false);
	});
});

describe('arrangeCandidates', () => {
	const c = (id: string, bookingDate: string, amount: number, fit: 'name' | 'amount' | null) => ({
		id,
		bookingDate,
		amount,
		fit
	});
	const list = [
		c('a', '2026-03-01', -5_00, null),
		c('b', '2026-05-01', -70_00, 'name'),
		c('c', '2026-04-01', -12_00, 'amount'),
		c('d', '2026-06-01', -1_00, null)
	];

	it('fitting first: two sections, newest first, counts of the whole list', () => {
		const r = arrangeCandidates(list, { show: 'alle', sort: 'passend' });
		expect(r.suggested.map((x) => x.id)).toEqual(['b', 'c']);
		expect(r.others.map((x) => x.id)).toEqual(['d', 'a']);
		expect(r.all).toBeNull();
		expect(r.counts).toEqual({ all: 4, fitting: 2, others: 2 });
	});

	it('other orders: one list; show narrows it down', () => {
		expect(
			arrangeCandidates(list, { show: 'alle', sort: 'aelteste' }).all?.map((x) => x.id)
		).toEqual(['a', 'c', 'b', 'd']);
		expect(arrangeCandidates(list, { show: 'alle', sort: 'betrag' }).all?.map((x) => x.id)).toEqual(
			['b', 'c', 'a', 'd']
		);
		const only = arrangeCandidates(list, { show: 'weitere', sort: 'neueste' });
		expect(only.all?.map((x) => x.id)).toEqual(['d', 'a']);
		expect(only.counts.all).toBe(4);
		expect(arrangeCandidates(list, { show: 'passend', sort: 'passend' }).others).toEqual([]);
	});

	it('sums the selection', () => {
		expect(selectionSum(list, ['b', 'c', 'x'])).toBe(-82_00);
		expect(selectionSum(list, [])).toBe(0);
	});
});
