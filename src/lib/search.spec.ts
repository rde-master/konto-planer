import { describe, expect, it } from 'vitest';
import { EMPTY_FILTER, filterChips, filterQuery, isFiltered, parseFilter } from './search';

const known = {
	accountIds: new Set(['a1', 'a2']),
	categoryIds: new Set(['c1']),
	tagIds: new Set(['t1'])
};

describe('parseFilter', () => {
	it('reads the URL and keeps only valid values', () => {
		const f = parseFilter(
			new URLSearchParams(
				'q= Netflix &konto=a1&von=2026-03-31&bis=2026-01-01&min=50&max=-10,5&richtung=out&kategorie=x&tag=t1'
			),
			known
		);
		expect(f).toEqual({
			text: 'Netflix',
			accountIds: ['a1'],
			from: '2026-01-01',
			to: '2026-03-31',
			min: 10_50,
			max: 50_00,
			direction: 'out',
			categoryId: null,
			tagId: 't1'
		});
		expect(parseFilter(new URLSearchParams('von=2026-02-30&richtung=x'), known)).toEqual(
			EMPTY_FILTER
		);
	});

	it('round-trips through the query string', () => {
		const f = parseFilter(new URLSearchParams('q=miete&min=10&kategorie=c1'), known);
		expect(filterQuery(f)).toBe('?q=miete&min=10%2C00&kategorie=c1');
		expect(parseFilter(new URLSearchParams(filterQuery(f).slice(1)), known)).toEqual(f);
		expect(filterQuery(EMPTY_FILTER)).toBe('');
		expect(filterQuery(EMPTY_FILTER, { anzahl: '200' })).toBe('?anzahl=200');
	});

	it('takes several accounts, each once and only known ones', () => {
		const f = parseFilter(new URLSearchParams('konto=a2&konto=x&konto=a1&konto=a2'), known);
		expect(f.accountIds).toEqual(['a2', 'a1']);
		expect(filterQuery(f)).toBe('?konto=a2&konto=a1');
	});
});

describe('chips', () => {
	it('one chip per active filter; the account alone is not a filter', () => {
		expect(isFiltered({ ...EMPTY_FILTER, accountIds: ['a1'] })).toBe(false);
		const f = { ...EMPTY_FILTER, text: 'x', min: 1000, direction: 'in' as const, tagId: 't1' };
		const chips = filterChips(f, { category: () => 'K', tag: () => 'Urlaub' });
		expect(chips.map((c) => c.label.replace(/\s/g, ' '))).toEqual([
			'„x“',
			'ab 10,00 €',
			'Einnahmen',
			'#Urlaub'
		]);
		expect(chips[0].without.text).toBe('');
		expect(isFiltered(chips[3].without)).toBe(true);
	});
});

describe('filter "nicht im Import"', () => {
	it('is read from the URL, written back and shown as a chip', () => {
		const f = parseFilter(new URLSearchParams('konto=a1&abgleich=pruefen'), known);
		expect(f.check).toBe(true);
		expect(isFiltered(f)).toBe(true);
		expect(filterQuery(f)).toBe('?konto=a1&abgleich=pruefen');
		const chips = filterChips(f, { category: () => '', tag: () => '' });
		expect(chips.map((c) => c.label)).toEqual(['Nicht im Import']);
		expect(filterQuery(chips[0].without)).toBe('?konto=a1');
	});

	it('is off for any other value', () => {
		const f = parseFilter(new URLSearchParams('abgleich=ja'), known);
		expect(f).toEqual(EMPTY_FILTER);
		expect(isFiltered(f)).toBe(false);
	});
});
