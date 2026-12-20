import { describe, expect, it } from 'vitest';
import {
	MAX_BULK,
	bulkIds,
	commonSuggestion,
	pickedIds,
	selectionSummary,
	categorizedShare,
	historyIndex,
	matchesSuggestion,
	parseSuggestionFilter,
	similarIds,
	suggestCategory,
	suggestionOptions,
	suggestionParam,
	suggestionReason,
	uncategorizedStats,
	type SuggestContext
} from './uncategorized.js';

const subject = {
	counterparty: 'Bäckerei Korn',
	purpose: 'Kartenzahlung',
	iban: null,
	bookingText: 'Kartenzahlung',
	bankCategory: 'Lebensmittel',
	key: 'baeckerei korn'
};

function ctx(over: Partial<SuggestContext> = {}): SuggestContext {
	return {
		rules: [],
		remembered: new Map(),
		history: new Map(),
		byName: new Map(),
		categoryIds: new Set(['food', 'bread', 'misc', 'gone-not']),
		...over
	};
}

describe('suggestCategory', () => {
	it('suggests nothing without anything known', () => {
		expect(suggestCategory(subject, ctx())).toBeNull();
	});

	it('takes a rule first, then the remembered, the history and the bank', () => {
		const all = ctx({
			rules: [{ field: 'counterparty', operator: 'contains', value: 'korn', categoryId: 'bread' }],
			remembered: new Map([['baeckerei korn', 'misc']]),
			history: new Map([['baeckerei korn', { categoryId: 'food', count: 4 }]]),
			byName: new Map([['lebensmittel', 'food']])
		});
		expect(suggestCategory(subject, all)).toEqual({
			categoryId: 'bread',
			reason: 'rule',
			count: 0
		});
		expect(suggestCategory(subject, { ...all, rules: [] })).toEqual({
			categoryId: 'misc',
			reason: 'remembered',
			count: 0
		});
		expect(suggestCategory(subject, { ...all, rules: [], remembered: new Map() })).toEqual({
			categoryId: 'food',
			reason: 'history',
			count: 4
		});
		expect(
			suggestCategory(subject, {
				...all,
				rules: [],
				remembered: new Map(),
				history: new Map()
			})
		).toEqual({ categoryId: 'food', reason: 'bank', count: 0 });
	});

	it('skips "none" remembered and categories that no longer exist', () => {
		const c = ctx({
			remembered: new Map([['baeckerei korn', null]]),
			history: new Map([['baeckerei korn', { categoryId: 'deleted', count: 2 }]]),
			byName: new Map([['lebensmittel', 'food']])
		});
		expect(suggestCategory(subject, c)?.reason).toBe('bank');
	});

	it('has no payee suggestion without payee key', () => {
		const c = ctx({ history: new Map([['baeckerei korn', { categoryId: 'food', count: 2 }]]) });
		expect(suggestCategory({ ...subject, key: null, bankCategory: null }, c)).toBeNull();
	});
});

describe('historyIndex', () => {
	it('picks the most frequent category, on a tie the newest', () => {
		const index = historyIndex([
			{ key: 'a', categoryId: 'x' },
			{ key: 'a', categoryId: 'y' },
			{ key: 'a', categoryId: 'y' },
			{ key: 'b', categoryId: 'z' },
			{ key: 'b', categoryId: 'x' },
			{ key: null, categoryId: 'x' }
		]);
		expect(index.get('a')).toEqual({ categoryId: 'y', count: 2 });
		expect(index.get('b')).toEqual({ categoryId: 'z', count: 1 });
		expect(index.size).toBe(2);
	});
});

describe('suggestionReason', () => {
	it('names where the suggestion comes from', () => {
		expect(suggestionReason({ categoryId: 'x', reason: 'history', count: 1 })).toBe(
			'wie eine frühere Buchung'
		);
		expect(suggestionReason({ categoryId: 'x', reason: 'history', count: 3 })).toBe(
			'wie 3 frühere Buchungen'
		);
		expect(suggestionReason({ categoryId: 'x', reason: 'rule', count: 0 })).toMatch(/Regel/);
	});
});

describe('suggestion filter', () => {
	const ids = new Set(['food']);
	it('reads and writes the URL value', () => {
		expect(parseSuggestionFilter('mit', ids)).toBe('with');
		expect(parseSuggestionFilter('ohne', ids)).toBe('without');
		expect(parseSuggestionFilter('food', ids)).toEqual({ categoryId: 'food' });
		expect(parseSuggestionFilter('unknown', ids)).toBe('all');
		expect(parseSuggestionFilter(null, ids)).toBe('all');
		for (const v of ['mit', 'ohne', 'food'])
			expect(suggestionParam(parseSuggestionFilter(v, ids))).toBe(v);
		expect(suggestionParam('all')).toBeNull();
	});

	it('matches items', () => {
		const withFood = { suggestion: { categoryId: 'food', reason: 'rule' as const, count: 0 } };
		const without = { suggestion: null };
		expect(matchesSuggestion(withFood, 'with')).toBe(true);
		expect(matchesSuggestion(without, 'with')).toBe(false);
		expect(matchesSuggestion(without, 'without')).toBe(true);
		expect(matchesSuggestion(withFood, { categoryId: 'food' })).toBe(true);
		expect(matchesSuggestion(withFood, { categoryId: 'misc' })).toBe(false);
	});

	it('lists the choices with counts, most bookings first', () => {
		const s = (categoryId: string) => ({ categoryId, reason: 'history' as const, count: 1 });
		const items = [
			{ suggestion: s('misc') },
			{ suggestion: s('food') },
			{ suggestion: s('food') },
			{ suggestion: null }
		];
		const names: Record<string, string> = { food: 'Lebensmittel', misc: 'Sonstiges' };
		expect(
			suggestionOptions(items, (id) => ({ label: names[id], color: 'green' })).map((o) => [
				o.param,
				o.label,
				o.count
			])
		).toEqual([
			[null, 'Alle', 4],
			['mit', 'Mit Vorschlag', 3],
			['ohne', 'Ohne Vorschlag', 1],
			['food', 'Lebensmittel', 2],
			['misc', 'Sonstiges', 1]
		]);
		expect(suggestionOptions([{ suggestion: null }], () => null).map((o) => o.param)).toEqual([
			null,
			'ohne'
		]);
	});
});

describe('similarIds', () => {
	it('gives the other bookings of the same payee', () => {
		const items = [
			{ id: '1', key: 'a' },
			{ id: '2', key: 'b' },
			{ id: '3', key: 'a' },
			{ id: '4', key: null }
		];
		expect(similarIds(items, '1')).toEqual(['3']);
		expect(similarIds(items, '4')).toEqual([]);
		expect(similarIds(items, 'x')).toEqual([]);
	});
});

describe('uncategorizedStats', () => {
	it('sums, counts and finds the payees with the most bookings', () => {
		const item = (id: string, key: string | null, amount: number, day: string, s = false) => ({
			id,
			key,
			title: key ?? 'Buchung',
			amount,
			bookingDate: day,
			suggestion: s ? { categoryId: 'x', reason: 'rule' as const, count: 0 } : null
		});
		const stats = uncategorizedStats([
			item('1', 'a', -500, '2026-12-05', true),
			item('2', 'b', 1000, '2026-12-04'),
			item('3', 'a', -300, '2026-11-02'),
			item('4', null, -200, '2026-10-01')
		]);
		expect(stats).toMatchObject({
			count: 4,
			expenses: -1000,
			income: 1000,
			withSuggestion: 1,
			oldest: '2026-10-01'
		});
		// Only payees with more than one booking; the newest booking opens the sheet.
		expect(stats.payees).toEqual([{ key: 'a', name: 'a', count: 2, sum: -800, firstId: '1' }]);
		expect(uncategorizedStats([]).oldest).toBeNull();
	});
});

describe('categorizedShare', () => {
	it('is the share of expenses with a category', () => {
		expect(categorizedShare(-1000, -250)).toBe(0.75);
		expect(categorizedShare(0, 0)).toBe(1);
		expect(categorizedShare(-1000, 0)).toBe(1);
	});
});

describe('choosing several bookings', () => {
	const items = [
		{ id: 'a', amount: -1000, suggestion: { categoryId: 'food' } },
		{ id: 'b', amount: -250, suggestion: { categoryId: 'food' } },
		{ id: 'c', amount: 4000, suggestion: null }
	];

	it('keeps the list order and drops ids no longer shown', () => {
		expect(pickedIds(items, ['c', 'x', 'a'])).toEqual(['a', 'c']);
	});

	it('counts and sums the chosen bookings', () => {
		expect(selectionSummary(items, ['a', 'c'])).toEqual({ count: 2, sum: 3000 });
		expect(selectionSummary(items, [])).toEqual({ count: 0, sum: 0 });
	});

	it('offers a suggestion only when all chosen share it', () => {
		expect(commonSuggestion(items, ['a', 'b'])).toBe('food');
		expect(commonSuggestion(items, ['a', 'c'])).toBeNull();
		expect(commonSuggestion(items, [])).toBeNull();
	});

	it('reads the ids of the form, unique and limited', () => {
		expect(bulkIds(['a', 'a', '', 'b'])).toEqual(['a', 'b']);
		expect(bulkIds(Array.from({ length: MAX_BULK + 1 }, (_, i) => `id${i}`))).toBeNull();
	});
});
