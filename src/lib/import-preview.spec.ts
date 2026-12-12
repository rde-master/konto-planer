import { describe, expect, it } from 'vitest';
import { rowFilters, rowGroup, selectable, shownBy } from './import-preview';

const transfer = { accountId: 'a', accountName: 'Sparbuch', counterBookingId: null };
const row = (status: 'new' | 'duplicate' | 'recurring' | 'replace' | 'interest', t = false) => ({
	status,
	transfer: t ? transfer : null
});

describe('rowGroup', () => {
	it('groups rows as the preview shows them', () => {
		expect(rowGroup(row('new'))).toBe('new');
		expect(rowGroup(row('new', true))).toBe('transfer');
		expect(rowGroup(row('recurring'))).toBe('recurring');
		// A recurring transfer stays with its recurring item.
		expect(rowGroup(row('recurring', true))).toBe('recurring');
		expect(rowGroup(row('replace'))).toBe('replace');
		// The bank's interest replaces the computed credit.
		expect(rowGroup(row('interest'))).toBe('replace');
		expect(rowGroup(row('duplicate'))).toBe('duplicate');
	});

	it('only duplicates cannot be selected', () => {
		expect(selectable(row('duplicate'))).toBe(false);
		expect(selectable(row('new', true))).toBe(true);
		expect(selectable(row('interest'))).toBe(true);
	});
});

describe('rowFilters', () => {
	it('counts the groups that occur, in a fixed order, after "Alle"', () => {
		const rows = [
			row('duplicate'),
			row('new'),
			row('new', true),
			row('new'),
			row('interest'),
			row('replace')
		];
		expect(rowFilters(rows)).toEqual([
			{ id: 'all', label: 'Alle', count: 6 },
			{ id: 'new', label: 'Neu', count: 2 },
			{ id: 'replace', label: 'Ersetzt', count: 2 },
			{ id: 'transfer', label: 'Umbuchung', count: 1 },
			{ id: 'duplicate', label: 'Dublette', count: 1 }
		]);
	});

	it('offers nothing to filter with a single group', () => {
		expect(rowFilters([])).toEqual([]);
		expect(rowFilters([row('new'), row('new')])).toEqual([]);
	});
});

describe('shownBy', () => {
	it('shows all rows or those of the chosen group', () => {
		expect(shownBy('all', row('duplicate'))).toBe(true);
		expect(shownBy('transfer', row('new', true))).toBe(true);
		expect(shownBy('new', row('new', true))).toBe(false);
		expect(shownBy('replace', row('interest'))).toBe(true);
	});
});
