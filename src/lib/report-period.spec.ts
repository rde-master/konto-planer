import { describe, expect, it } from 'vitest';
import {
	categoryPeriod,
	payeeYearRange,
	periodPairs,
	readPeriodState,
	viewYear
} from './report-period.js';

const today = '2026-12-20';
const read = (query: string) => readPeriodState(new URLSearchParams(query));

describe('readPeriodState', () => {
	it('reads valid parameters and drops invalid ones', () => {
		expect(read('jahr=2025&zeitraum=2025-03&monat=2025-04&von=2025-01-01&bis=2025-06-30')).toEqual({
			year: 2025,
			period: '2025-03',
			month: '2025-04',
			from: '2025-01-01',
			to: '2025-06-30'
		});
		expect(read('jahr=abc&zeitraum=2025-13&monat=x&von=1.1.2025')).toEqual({
			year: null,
			period: null,
			month: null,
			from: null,
			to: null
		});
		expect(read('jahr=1800').year).toBeNull();
		expect(read('zeitraum=2024').period).toBe('2024');
	});
});

describe('categoryPeriod', () => {
	it('prefers the own choice, then another year as a whole, then this month', () => {
		expect(categoryPeriod(read('zeitraum=2025-03&jahr=2024'), today)).toBe('2025-03');
		expect(categoryPeriod(read('jahr=2024'), today)).toBe('2024');
		expect(categoryPeriod(read('jahr=2026'), today)).toBe('2026-12');
		expect(categoryPeriod(read(''), today)).toBe('2026-12');
	});
});

describe('viewYear', () => {
	it('takes the shared year, else the year of the categories', () => {
		expect(viewYear(read('jahr=2024&zeitraum=2025-03'), today)).toBe(2024);
		expect(viewYear(read('zeitraum=2025-03'), today)).toBe(2025);
		expect(viewYear(read(''), today)).toBe(2026);
	});
});

describe('payeeYearRange', () => {
	it('shows the shared year as a whole unless the view has own days', () => {
		expect(payeeYearRange(read('jahr=2024'))).toEqual({ from: '2024-01-01', to: '2024-12-31' });
		expect(payeeYearRange(read('jahr=2024&von=2024-03-01&bis=2024-03-31'))).toBeNull();
		expect(payeeYearRange(read(''))).toBeNull();
	});
});

describe('periodPairs', () => {
	it('keeps the year and the choices that fit it', () => {
		expect(
			periodPairs(
				read('jahr=2025&zeitraum=2025-03&monat=2025-04&von=2025-01-01&bis=2025-12-31'),
				today
			)
		).toEqual([
			['jahr', '2025'],
			['zeitraum', '2025-03'],
			['monat', '2025-04'],
			['von', '2025-01-01'],
			['bis', '2025-12-31']
		]);
	});

	it('drops choices of another year', () => {
		expect(
			periodPairs(
				read('jahr=2024&zeitraum=2025-03&monat=2025-04&von=2025-01-01&bis=2025-12-31'),
				today
			)
		).toEqual([['jahr', '2024']]);
	});

	it('needs no parameter for the current year and month', () => {
		expect(periodPairs(read('jahr=2026&zeitraum=2026-12'), today)).toEqual([]);
		expect(periodPairs(read('jahr=2026&zeitraum=2026-05'), today)).toEqual([
			['zeitraum', '2026-05']
		]);
	});
});
