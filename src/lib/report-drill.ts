// The bookings behind a number of the reports ("Auswertungen"): tapping a category or a month
// opens them in a sheet. Same rules as the reports themselves: transfers count if the user counts
// them (in a category only where they leave), credit-card settlements not; split bookings count with the part in the
// category.
import { bookingTitle } from './booking-list.js';
import { categoryShares } from './splits.js';
import {
	countsAsSpending,
	countsInReports,
	type CategoryNode,
	type ReportBooking
} from './reports.js';

export type DrillBooking = ReportBooking & {
	counterparty: string | null;
	purpose: string | null;
	altName: string | null;
	accountName: string;
};

/** `category`: id of a main or subcategory, null = without category. */
export type DrillFilter =
	{ kind: 'category'; categoryId: string | null } | { kind: 'flow'; direction: 'in' | 'out' };

export type DrillEntry = {
	id: string;
	date: string;
	title: string;
	account: string;
	/** Signed cents counted here (for a split booking only the part). */
	amount: number;
	/** The whole booking when only a part counts, otherwise null. */
	whole: number | null;
};

export type DrillResult = {
	entries: DrillEntry[];
	/** Sum of all entries (signed), also of those cut off. */
	total: number;
	/** Entries left out beyond the limit. */
	more: number;
};

/**
 * What the sheet of the reports shows: the bookings of one or two queries (`/api/auswertungen`),
 * or a fixed list of recurring items (fixed costs).
 */
export type Drill = {
	title: string;
	sections?: { label?: string; query: string }[];
	items?: { id: string; name: string; amount: number }[];
	/** Query of the booking list with the same bookings (where its filters can express them). */
	link?: string;
};

export const DRILL_LIMIT = 300;
export const NO_CATEGORY = 'ohne';

/** The filter from the query (`kategorie` = id or "ohne", `richtung` = in/out), or null. */
export function parseDrillFilter(params: URLSearchParams): DrillFilter | null {
	const category = params.get('kategorie');
	if (category === NO_CATEGORY) return { kind: 'category', categoryId: null };
	if (category && /^[0-9a-f-]{36}$/i.test(category))
		return { kind: 'category', categoryId: category };
	const direction = params.get('richtung');
	if (direction === 'in' || direction === 'out') return { kind: 'flow', direction };
	return null;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

function validDate(value: string | null): string | null {
	if (!value || !DATE.test(value)) return null;
	const d = new Date(`${value}T00:00:00Z`);
	return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(value) ? value : null;
}

/** The period of the query (`von`, `bis`, at most two years), or null. */
export function parseDrillRange(params: URLSearchParams): { from: string; to: string } | null {
	const from = validDate(params.get('von'));
	const to = validDate(params.get('bis'));
	if (!from || !to || from > to) return null;
	const days = (Date.parse(to) - Date.parse(from)) / 86_400_000;
	return days <= 731 ? { from, to } : null;
}

/** Whether a share's category belongs to the asked one (a main category includes its subs). */
function inCategory(
	categoryId: string | null,
	asked: string | null,
	byId: Map<string, CategoryNode>
): boolean {
	const cat = categoryId ? byId.get(categoryId) : undefined;
	if (asked === null) return !cat;
	return !!cat && (cat.id === asked || cat.parentId === asked);
}

/** The bookings behind a report figure, newest first, at most `limit`. */
export function drillEntries(
	bookings: DrillBooking[],
	categories: CategoryNode[],
	filter: DrillFilter,
	alt: boolean,
	limit = DRILL_LIMIT
): DrillResult {
	const byId = new Map(categories.map((c) => [c.id, c]));
	const all: DrillEntry[] = [];
	for (const b of bookings) {
		if (!countsInReports(b)) continue;
		let amount: number;
		let split = false;
		if (filter.kind === 'flow') {
			if (filter.direction === 'in' ? b.amount <= 0 : b.amount >= 0) continue;
			amount = b.amount;
		} else {
			// As in `expensesByCategory()`: an arriving transfer is no refund.
			if (!countsAsSpending(b)) continue;
			const shares = categoryShares(b, b.parts).filter((s) =>
				inCategory(s.categoryId, filter.categoryId, byId)
			);
			if (!shares.length) continue;
			amount = shares.reduce((s, x) => s + x.amount, 0);
			split = b.parts.length > 0;
		}
		all.push({
			id: b.id,
			date: b.bookingDate,
			title: bookingTitle(b, alt),
			account: b.accountName,
			amount,
			whole: split && amount !== b.amount ? b.amount : null
		});
	}
	all.sort((a, b) => b.date.localeCompare(a.date) || a.amount - b.amount);
	return {
		entries: all.slice(0, limit),
		total: all.reduce((s, e) => s + e.amount, 0),
		more: Math.max(0, all.length - limit)
	};
}
