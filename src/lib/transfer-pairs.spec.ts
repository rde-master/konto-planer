import { describe, expect, it } from 'vitest';
import { transferPairs, type PairBooking } from './transfer-pairs';

const GIRO = 'giro';
const HOUSE = 'house';

function b(id: string, accountId: string, bookingDate: string, counter: string | null = null) {
	return { id, accountId, bookingDate, counterBookingId: counter } satisfies PairBooking;
}

describe('transferPairs', () => {
	it('pairs the two sides of a due item, paying side as out', () => {
		const pairs = transferPairs(
			[b('in1', HOUSE, '2026-11-17'), b('out1', GIRO, '2026-11-16')],
			[{ id: 'd1', bookingId: 'out1', targetBookingId: 'in1' }],
			GIRO
		);
		expect(pairs).toHaveLength(1);
		expect(pairs[0]).toMatchObject({ key: 'd1', date: '2026-11-17' });
		expect(pairs[0].out?.id).toBe('out1');
		expect(pairs[0].in?.id).toBe('in1');
	});

	it('pairs counter bookings without due item and leaves lone sides alone', () => {
		const pairs = transferPairs(
			[
				b('out2', GIRO, '2026-10-15', 'in2'),
				b('in2', HOUSE, '2026-10-15', 'out2'),
				b('out3', GIRO, '2026-09-15'),
				b('in4', HOUSE, '2026-08-15')
			],
			[],
			GIRO
		);
		expect(pairs.map((p) => [p.out?.id ?? null, p.in?.id ?? null])).toEqual([
			['out2', 'in2'],
			['out3', null],
			[null, 'in4']
		]);
	});

	it('newest first; a due item whose bookings are not loaded is left out', () => {
		const pairs = transferPairs(
			[b('a', GIRO, '2026-01-15'), b('c', GIRO, '2026-03-15')],
			[
				{ id: 'd0', bookingId: 'gone', targetBookingId: null },
				{ id: 'd1', bookingId: 'a', targetBookingId: null }
			],
			GIRO
		);
		expect(pairs.map((p) => p.key)).toEqual(['c', 'd1']);
	});

	it('never pairs two bookings of the same account', () => {
		const pairs = transferPairs(
			[b('x', GIRO, '2026-02-01', 'y'), b('y', GIRO, '2026-02-01', 'x')],
			[],
			GIRO
		);
		expect(pairs).toHaveLength(2);
		expect(pairs.every((p) => p.in === null)).toBe(true);
	});
});
