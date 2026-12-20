// Bookings without category: suggestions from similar bookings, filters and figures for the
// page "Ohne Kategorie". Pure – the server loads the bookings and what is known about payees.
import { categoryByRules, type Rule, type RuleSubject } from './rules.js';

/** Where a suggestion comes from – in this order of precedence. */
export type SuggestionReason = 'rule' | 'remembered' | 'history' | 'bank';

export type Suggestion = {
	categoryId: string;
	reason: SuggestionReason;
	/** `history`: how many earlier bookings of the payee have the category. */
	count: number;
};

export type SuggestSubject = RuleSubject & {
	/** `payeeKey()` of the booking (null without payee). */
	key: string | null;
};

export type SuggestContext = {
	rules: Rule[];
	/** Category remembered for a payee (`counterparty_categories`; null = chosen "none"). */
	remembered: Map<string, string | null>;
	/** Most frequent category of the payee's categorised bookings (`historyIndex()`). */
	history: Map<string, { categoryId: string; count: number }>;
	/** Own categories by lower-case name, for the bank's category. */
	byName: Map<string, string>;
	/** Existing category ids – a suggestion must name one. */
	categoryIds: Set<string>;
};

/**
 * Suggested category of a booking without one: a category rule that fits, the category
 * remembered for the payee, the one most bookings of the same payee have, or an own category
 * named like the bank's. Null if nothing is known.
 */
export function suggestCategory(b: SuggestSubject, ctx: SuggestContext): Suggestion | null {
	const valid = (id: string | null | undefined): id is string => !!id && ctx.categoryIds.has(id);
	const rule = categoryByRules(ctx.rules, b);
	if (valid(rule)) return { categoryId: rule, reason: 'rule', count: 0 };
	if (b.key) {
		const remembered = ctx.remembered.get(b.key);
		if (valid(remembered)) return { categoryId: remembered, reason: 'remembered', count: 0 };
		const seen = ctx.history.get(b.key);
		if (seen && valid(seen.categoryId))
			return { categoryId: seen.categoryId, reason: 'history', count: seen.count };
	}
	const bank = b.bankCategory?.trim().toLowerCase();
	const named = bank ? ctx.byName.get(bank) : undefined;
	if (valid(named)) return { categoryId: named, reason: 'bank', count: 0 };
	return null;
}

/**
 * Most frequent category per payee key among categorised bookings; on a tie the one of the
 * most recent booking. `rows` newest first.
 */
export function historyIndex(
	rows: { key: string | null; categoryId: string }[]
): Map<string, { categoryId: string; count: number }> {
	const counts = new Map<string, Map<string, { count: number; rank: number }>>();
	rows.forEach((r, rank) => {
		if (!r.key) return;
		const per = counts.get(r.key) ?? new Map<string, { count: number; rank: number }>();
		const c = per.get(r.categoryId);
		if (c) c.count++;
		else per.set(r.categoryId, { count: 1, rank });
		counts.set(r.key, per);
	});
	const out = new Map<string, { categoryId: string; count: number }>();
	for (const [key, per] of counts) {
		let best: { categoryId: string; count: number; rank: number } | null = null;
		for (const [categoryId, c] of per)
			if (!best || c.count > best.count || (c.count === best.count && c.rank < best.rank))
				best = { categoryId, ...c };
		if (best) out.set(key, { categoryId: best.categoryId, count: best.count });
	}
	return out;
}

/** "wie 4 frühere Buchungen", "nach einer Regel", … */
export function suggestionReason(s: Suggestion): string {
	switch (s.reason) {
		case 'rule':
			return 'nach einer Kategorie-Regel';
		case 'remembered':
			return 'für diesen Empfänger gemerkt';
		case 'history':
			return s.count === 1 ? 'wie eine frühere Buchung' : `wie ${s.count} frühere Buchungen`;
		case 'bank':
			return 'nach der Kategorie der Bank';
	}
}

/** Filter of the list by suggestion: all, with, without, or one suggested category. */
export type SuggestionFilter = 'all' | 'with' | 'without' | { categoryId: string };

/** `vorschlag` in the URL: `mit`, `ohne`, a category id; anything else = all. */
export function parseSuggestionFilter(
	value: string | null,
	categoryIds: Set<string>
): SuggestionFilter {
	if (value === 'mit') return 'with';
	if (value === 'ohne') return 'without';
	if (value && categoryIds.has(value)) return { categoryId: value };
	return 'all';
}

export function suggestionParam(f: SuggestionFilter): string | null {
	if (f === 'all') return null;
	if (f === 'with') return 'mit';
	if (f === 'without') return 'ohne';
	return f.categoryId;
}

type Item = { suggestion: Suggestion | null };

export function matchesSuggestion(item: Item, f: SuggestionFilter): boolean {
	if (f === 'all') return true;
	if (f === 'with') return item.suggestion !== null;
	if (f === 'without') return item.suggestion === null;
	return item.suggestion?.categoryId === f.categoryId;
}

export type SuggestionOption = {
	/** Value of `vorschlag` (null = all). */
	param: string | null;
	label: string;
	count: number;
	/** Colour name of the suggested category (only for categories). */
	color?: string | null;
};

/**
 * Choices of the filter with their counts: all, with and without suggestion, then each
 * suggested category, most bookings first. Empty kinds are left out (except "Alle").
 */
export function suggestionOptions(
	items: Item[],
	category: (id: string) => { label: string; color: string | null } | null
): SuggestionOption[] {
	const per = new Map<string, number>();
	let withCount = 0;
	for (const i of items)
		if (i.suggestion) {
			withCount++;
			per.set(i.suggestion.categoryId, (per.get(i.suggestion.categoryId) ?? 0) + 1);
		}
	const out: SuggestionOption[] = [{ param: null, label: 'Alle', count: items.length }];
	if (withCount) out.push({ param: 'mit', label: 'Mit Vorschlag', count: withCount });
	if (items.length - withCount)
		out.push({ param: 'ohne', label: 'Ohne Vorschlag', count: items.length - withCount });
	const cats = [...per]
		.map(([id, count]) => ({ id, count, c: category(id) }))
		.filter((x) => x.c !== null)
		.sort((a, b) => b.count - a.count || a.c!.label.localeCompare(b.c!.label, 'de'));
	for (const x of cats)
		out.push({ param: x.id, label: x.c!.label, count: x.count, color: x.c!.color });
	return out;
}

/** Other bookings of the same payee among those without category (`key` from `payeeKey()`). */
export function similarIds(items: { id: string; key: string | null }[], id: string): string[] {
	const key = items.find((i) => i.id === id)?.key;
	if (!key) return [];
	return items.filter((i) => i.id !== id && i.key === key).map((i) => i.id);
}

export type UncategorizedStats = {
	count: number;
	/** Sum of the expenses without category (negative cents). */
	expenses: number;
	/** Sum of the income without category (positive cents). */
	income: number;
	/** Bookings with a suggestion – these are one tap each. */
	withSuggestion: number;
	/** Date of the oldest booking without category (null without any). */
	oldest: string | null;
	/** Payees with the most bookings without category (at most `top`). */
	payees: { key: string; name: string; count: number; sum: number; firstId: string }[];
};

/** Figures of the dashboard on top of the page. `items` newest first. */
export function uncategorizedStats(
	items: {
		id: string;
		key: string | null;
		title: string;
		amount: number;
		bookingDate: string;
		suggestion: Suggestion | null;
	}[],
	top = 5
): UncategorizedStats {
	const payees = new Map<
		string,
		{ key: string; name: string; count: number; sum: number; firstId: string }
	>();
	let expenses = 0;
	let income = 0;
	let withSuggestion = 0;
	let oldest: string | null = null;
	for (const i of items) {
		if (i.amount < 0) expenses += i.amount;
		else income += i.amount;
		if (i.suggestion) withSuggestion++;
		if (!oldest || i.bookingDate < oldest) oldest = i.bookingDate;
		if (!i.key) continue;
		const p = payees.get(i.key);
		if (p) {
			p.count++;
			p.sum += i.amount;
		} else
			payees.set(i.key, {
				key: i.key,
				name: i.title,
				count: 1,
				sum: i.amount,
				firstId: i.id
			});
	}
	return {
		count: items.length,
		expenses,
		income,
		withSuggestion,
		oldest,
		payees: [...payees.values()]
			.filter((p) => p.count > 1)
			.sort((a, b) => b.count - a.count || a.sum - b.sum)
			.slice(0, top)
	};
}

/** Share (0..1) of the expenses of a period that have a category. 1 without expenses. */
export function categorizedShare(total: number, uncategorized: number): number {
	if (total >= 0) return 1;
	return Math.max(0, Math.min(1, 1 - uncategorized / total));
}

// "Auswählen": several bookings get one category at once.

/** At most this many bookings per sending. */
export const MAX_BULK = 500;

type Picked = { id: string; amount: number; suggestion: { categoryId: string } | null };

/** The ticked ids that are still in the list, in list order, at most `MAX_BULK`. */
export function pickedIds(items: { id: string }[], ticked: readonly string[]): string[] {
	const set = new Set(ticked);
	return items
		.filter((i) => set.has(i.id))
		.map((i) => i.id)
		.slice(0, MAX_BULK);
}

/** Count and sum (cents with sign) of the chosen bookings. */
export function selectionSummary(items: Picked[], ids: readonly string[]) {
	const set = new Set(ids);
	const chosen = items.filter((i) => set.has(i.id));
	return { count: chosen.length, sum: chosen.reduce((s, i) => s + i.amount, 0) };
}

/** The suggestion every chosen booking shares, else null. */
export function commonSuggestion(items: Picked[], ids: readonly string[]): string | null {
	const set = new Set(ids);
	const chosen = items.filter((i) => set.has(i.id));
	const first = chosen[0]?.suggestion?.categoryId;
	if (!first) return null;
	return chosen.every((i) => i.suggestion?.categoryId === first) ? first : null;
}

/** The `id` fields of a form: unique, non-empty; null when there are more than `MAX_BULK`. */
export function bulkIds(values: FormDataEntryValue[]): string[] | null {
	const ids = [...new Set(values.filter((v): v is string => typeof v === 'string' && v !== ''))];
	return ids.length > MAX_BULK ? null : ids;
}
