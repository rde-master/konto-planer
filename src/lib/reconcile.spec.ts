import { describe, expect, it } from 'vitest';
import {
	bankState,
	checkAdvice,
	coveredPeriod,
	differenceText,
	explainDifference,
	inPeriods,
	pendingText
} from './reconcile';

describe('coveredPeriod', () => {
	it('covers the whole file when it was taken over on a later day', () => {
		expect(coveredPeriod('2026-11-03', '2026-11-28', '2026-11-29')).toEqual({
			from: '2026-11-03',
			to: '2026-11-28'
		});
	});

	it('leaves out the last day while that day is not over', () => {
		// Exported and imported at noon: the bank may still book for this day.
		expect(coveredPeriod('2026-11-03', '2026-11-28', '2026-11-28')).toEqual({
			from: '2026-11-03',
			to: '2026-11-27'
		});
		expect(coveredPeriod('2026-11-28', '2026-11-28', '2026-11-28')).toBeNull();
	});
});

describe('bankState', () => {
	const periods = [
		{ from: '2026-10-01', to: '2026-10-31' },
		{ from: '2026-11-10', to: '2026-11-20' }
	];

	it('confirms what came from the export, whenever it was', () => {
		expect(bankState({ checksum: 'abc', bookingDate: '2026-11-05' }, periods, '2026-01-01')).toBe(
			'confirmed'
		);
	});

	it('asks to check a booking in an imported period that was not in the export', () => {
		expect(bankState({ checksum: null, bookingDate: '2026-10-15' }, periods, '2026-01-01')).toBe(
			'check'
		);
		expect(bankState({ checksum: null, bookingDate: '2026-11-20' }, periods, '2026-01-01')).toBe(
			'check'
		);
	});

	it('waits for the next export on days no import covers', () => {
		// Between two files, and after the last one.
		expect(bankState({ checksum: null, bookingDate: '2026-11-05' }, periods, '2026-01-01')).toBe(
			'pending'
		);
		expect(bankState({ checksum: null, bookingDate: '2026-11-21' }, periods, '2026-01-01')).toBe(
			'pending'
		);
		expect(inPeriods('2026-11-21', periods)).toBe(false);
	});

	it('marks a provisional booking as waiting even on an account without imports', () => {
		const b = { checksum: null, bookingDate: '2026-11-21' };
		expect(bankState({ ...b, source: 'provisional' }, [], '2026-01-01')).toBe('pending');
		// Entered by hand where no export is ever imported: nothing to wait for.
		expect(bankState({ ...b, source: 'manual' }, [], '2026-01-01')).toBeNull();
	});

	it('leaves bookings before the opening date alone: they do not count', () => {
		expect(
			bankState({ checksum: null, bookingDate: '2026-10-15' }, periods, '2026-10-20')
		).toBeNull();
	});
});

describe('explainDifference', () => {
	const base = { bankBalance: 1_000_00, unconfirmedSum: 0, openingDaySum: 0 };

	it('finds nothing when app and bank agree', () => {
		expect(explainDifference({ ...base, appBalance: 1_000_00 })).toEqual({
			diff: 0,
			rest: 0,
			cause: 'match'
		});
	});

	it('blames the bookings that were not in the export when they are the whole difference', () => {
		// A provisional debit of 29,99 € the bank never booked: the app is that much lower.
		expect(explainDifference({ ...base, appBalance: 970_01, unconfirmedSum: -29_99 })).toEqual({
			diff: -29_99,
			rest: 0,
			cause: 'unconfirmed'
		});
	});

	it('recognises an opening balance that already contained the opening day', () => {
		// The bookings of the opening day (−120 €) were counted on top of the balance of its evening.
		expect(explainDifference({ ...base, appBalance: 880_00, openingDaySum: -120_00 })).toEqual({
			diff: -120_00,
			rest: -120_00,
			cause: 'opening_day'
		});
		// … also when there are bookings to check besides.
		expect(
			explainDifference({
				...base,
				appBalance: 850_01,
				unconfirmedSum: -29_99,
				openingDaySum: -120_00
			})
		).toMatchObject({ rest: -120_00, cause: 'opening_day' });
	});

	it('cannot name the cause otherwise', () => {
		expect(explainDifference({ ...base, appBalance: 1_050_00, openingDaySum: -120_00 })).toEqual({
			diff: 50_00,
			rest: 50_00,
			cause: 'unknown'
		});
	});
});

describe('checkAdvice', () => {
	it('gives advice for every kind of booking', () => {
		for (const source of [
			'provisional',
			'manual',
			'adjustment',
			'settlement',
			'interest',
			'goal',
			'import'
		])
			expect(checkAdvice(source).length).toBeGreaterThan(40);
		expect(checkAdvice('provisional')).toContain('verschiebe');
		expect(pendingText('provisional')).toContain('Vorläufig gebucht');
		expect(pendingText('manual')).toContain('Der nächste Import');
		expect(checkAdvice('manual')).toContain('lösche');
	});
});

describe('differenceText', () => {
	const text = (r: Parameters<typeof differenceText>[0]) =>
		differenceText(r, '2026-11-01').replace(/\u00a0/g, ' ');

	it('says that the balance agrees, and reminds of bookings still to check', () => {
		expect(text({ diff: 0, rest: 0, cause: 'match', toCheckCount: 0 })).toBe(
			'Der Stand stimmt mit der Bank überein.'
		);
		expect(text({ diff: 0, rest: 0, cause: 'match', toCheckCount: 2 })).toContain(
			'2 Buchungen standen trotzdem nicht im Auszug'
		);
	});

	it('names the bookings that were not in the export as the cause', () => {
		expect(text({ diff: -29_99, rest: 0, cause: 'unconfirmed', toCheckCount: 1 })).toContain(
			'Die Differenz von −29,99 € entspricht genau den Buchungen'
		);
	});

	it('tells how to put an opening balance right that contains the opening day', () => {
		const t = text({ diff: -120_00, rest: -120_00, cause: 'opening_day', toCheckCount: 0 });
		expect(t).toContain('Buchungen vom 01.11.2026');
		expect(t).toContain('„Stand am“ auf den 02.11.2026');
	});

	it('lists what else can be wrong', () => {
		const t = text({ diff: 50_00, rest: 80_00, cause: 'unknown', toCheckCount: 3 });
		expect(t).toContain('bleiben +80,00 € Differenz');
		expect(t).toContain('Startsaldo');
		expect(t).toContain('fehlt der Import');
	});
});
