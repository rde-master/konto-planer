// The list of recurring items: search, filter, order, and the marks of a row.
import type { AccountColor } from './colors.js';
import { INTERVAL_LABELS, type Interval } from './recurring.js';

export const LIST_KINDS = ['expense', 'income', 'transfer'] as const;
export type ListKind = (typeof LIST_KINDS)[number];
export const LIST_KIND_LABELS: Record<ListKind, string> = {
	expense: 'Ausgaben',
	income: 'Einnahmen',
	transfer: 'Umbuchungen'
};

export const LIST_SORTS = ['due', 'name', 'amount', 'category'] as const;
export type ListSort = (typeof LIST_SORTS)[number];
export const LIST_SORT_LABELS: Record<ListSort, string> = {
	due: 'Nächste Fälligkeit',
	name: 'Name',
	amount: 'Betrag',
	category: 'Kategorie'
};

/** Value of the category filter for items without a category. */
export const NO_CATEGORY = 'ohne';

export type ListFilter = {
	text: string;
	kind: ListKind | null;
	/** Name of a main category (its subcategories count), or `NO_CATEGORY`. */
	category: string | null;
	interval: Interval | null;
	sort: ListSort;
	/** Account whose items are listed (`ALL_ACCOUNTS` = every account); null = the overview. */
	account: string | null;
	/** The items as rows or as tiles of their categories; null = `defaultView()`. */
	view: ListView | null;
};

export const LIST_VIEWS = ['list', 'categories'] as const;
export type ListView = (typeof LIST_VIEWS)[number];

/** Value of `konto` for the list of every account. */
export const ALL_ACCOUNTS = 'alle';

export const EMPTY_LIST_FILTER: ListFilter = {
	text: '',
	kind: null,
	category: null,
	interval: null,
	sort: 'due',
	account: null,
	view: null
};

const URL_KINDS: Record<string, ListKind> = {
	ausgaben: 'expense',
	einnahmen: 'income',
	umbuchungen: 'transfer'
};
const URL_SORTS: Record<string, ListSort> = {
	name: 'name',
	betrag: 'amount',
	kategorie: 'category'
};
const FILTER_INTERVALS = Object.keys(INTERVAL_LABELS).filter((i) => i !== 'once') as Interval[];

const URL_VIEWS: Record<string, ListView> = { kategorien: 'categories', liste: 'list' };

const keyOf = <T extends string>(map: Record<string, T>, value: T) =>
	Object.keys(map).find((k) => map[k] === value);

/**
 * Filter from the page's address (`konto`, `q`, `art`, `kategorie`, `rhythmus`, `sortierung`,
 * `ansicht`).
 */
export function parseListFilter(params: Pick<URLSearchParams, 'get'>): ListFilter {
	const interval = params.get('rhythmus') as Interval | null;
	return {
		text: (params.get('q') ?? '').trim().slice(0, 100),
		kind: URL_KINDS[params.get('art') ?? ''] ?? null,
		category: params.get('kategorie')?.trim().slice(0, 100) || null,
		interval: interval && FILTER_INTERVALS.includes(interval) ? interval : null,
		sort: URL_SORTS[params.get('sortierung') ?? ''] ?? 'due',
		account: params.get('konto')?.trim().slice(0, 64) || null,
		view: URL_VIEWS[params.get('ansicht') ?? ''] ?? null
	};
}

/** Query string of a filter without "?" ('' = everything, ordered by due date). */
export function listQuery(f: ListFilter): string {
	const p = new URLSearchParams();
	if (f.account) p.set('konto', f.account);
	if (f.text.trim()) p.set('q', f.text.trim());
	if (f.kind) p.set('art', keyOf(URL_KINDS, f.kind)!);
	if (f.category) p.set('kategorie', f.category);
	if (f.interval) p.set('rhythmus', f.interval);
	if (f.sort !== 'due') p.set('sortierung', keyOf(URL_SORTS, f.sort)!);
	if (f.view && f.view !== defaultView(f)) p.set('ansicht', keyOf(URL_VIEWS, f.view)!);
	return p.toString();
}

/**
 * Whether the page shows the list instead of the overview: an account is chosen, or the address
 * filters or orders (older links like `?kategorie=…` keep opening the list of every account).
 */
export function showsList(f: ListFilter): boolean {
	return f.account !== null || isFiltered(f) || f.sort !== 'due' || viewOf(f) !== defaultView(f);
}

/**
 * The view without a choice in the address: one account opens with the tiles of its
 * categories; every account (the overview has their categories) and a filtered list with rows.
 */
export function defaultView(f: ListFilter): ListView {
	return f.account && f.account !== ALL_ACCOUNTS && !isFiltered(f) ? 'categories' : 'list';
}

/** The view shown: the chosen one, else the default. */
export function viewOf(f: ListFilter): ListView {
	return f.view ?? defaultView(f);
}

/** Whether the filter hides items (the order alone does not). */
export function isFiltered(f: ListFilter): boolean {
	return Boolean(f.text.trim() || f.kind || f.category || f.interval);
}

export type ListItem = {
	name: string;
	altName?: string | null;
	kind: string;
	/** Source and target of a transfer (for the kind filter on one account). */
	accountId?: string;
	targetAccountId?: string | null;
	counterparty: string | null;
	iban: string | null;
	note: string | null;
	interval: Interval;
	amount: number | null;
	nextDue: string | null;
	category: { name: string; parentName: string | null } | null;
};

/** Main category of an item ("Wohnen" for "Wohnen › Strom"), null without a category. */
export function mainCategory(item: Pick<ListItem, 'category'>): string | null {
	return item.category ? (item.category.parentName ?? item.category.name) : null;
}

/** "Wohnen › Strom" – as in the booking list. */
export function categoryLabel(item: Pick<ListItem, 'category'>): string | null {
	const c = item.category;
	return c ? (c.parentName ? `${c.parentName} › ${c.name}` : c.name) : null;
}

const lower = (s: string) => s.toLocaleLowerCase('de');

/** Title of an item: its alternative name if the user wants those shown, else its name. */
export function listTitle(item: Pick<ListItem, 'name' | 'altName'>, alt: boolean): string {
	return (alt ? item.altName?.trim() : '') || item.name;
}

/** The item's own name where the title shows the alternative one (null: the title is the name). */
export function replacedName(
	item: Pick<ListItem, 'name' | 'altName'>,
	alt: boolean
): string | null {
	return listTitle(item, alt) === item.name ? null : item.name;
}

/**
 * Whether the item is of the filtered kind. A transfer is also an expense where it leaves and
 * income where it arrives: on one account (`accountId`) by its direction there, across all
 * accounts it is both.
 */
function ofKind(item: ListItem, kind: ListKind, accountId: string | null): boolean {
	if (item.kind === kind) return true;
	if (item.kind !== 'transfer' || kind === 'transfer') return false;
	if (!accountId) return true;
	return kind === 'expense' ? item.accountId === accountId : item.targetAccountId === accountId;
}

/**
 * Every word of the search occurs in name, alternative name, payee, category, IBAN or note.
 * `accountId`: the list shows one account (decides a transfer's direction).
 */
export function matchesList(
	item: ListItem,
	f: ListFilter,
	accountId: string | null = null
): boolean {
	if (f.kind && !ofKind(item, f.kind, accountId)) return false;
	if (f.interval && item.interval !== f.interval) return false;
	if (f.category) {
		const main = mainCategory(item);
		if (
			f.category === NO_CATEGORY
				? // Transfers without a category are "Umbuchungen", not "without".
					main !== null || item.kind === 'transfer'
				: main === null || lower(main) !== lower(f.category)
		)
			return false;
	}
	const words = lower(f.text).split(/\s+/).filter(Boolean);
	if (!words.length) return true;
	const hay = lower(
		[item.name, item.altName, item.counterparty, categoryLabel(item), item.iban, item.note]
			.filter(Boolean)
			.join(' ')
	);
	const compact = hay.replace(/\s+/g, '');
	return words.every((w) => hay.includes(w) || compact.includes(w));
}

/**
 * Order of the rows inside an account; the title decides between equals (`alt`: the
 * alternative names are shown, so they sort).
 */
export function compareList(a: ListItem, b: ListItem, sort: ListSort, alt = false): number {
	const byName =
		listTitle(a, alt).localeCompare(listTitle(b, alt), 'de') || a.name.localeCompare(b.name, 'de');
	if (sort === 'name') return byName;
	if (sort === 'amount') return Math.abs(b.amount ?? 0) - Math.abs(a.amount ?? 0) || byName;
	if (sort === 'category') {
		const [ca, cb] = [categoryLabel(a), categoryLabel(b)];
		// Without a category last.
		if (ca === null || cb === null) return (ca === null ? 1 : 0) - (cb === null ? 1 : 0) || byName;
		return ca.localeCompare(cb, 'de') || byName;
	}
	// Running items by next due date, ended ones last.
	return (a.nextDue ?? '9999').localeCompare(b.nextDue ?? '9999') || byName;
}

/** Choices of the filters: only what occurs in the list. */
export function listOptions(items: ListItem[]): {
	kinds: ListKind[];
	categories: string[];
	uncategorized: boolean;
	intervals: Interval[];
} {
	const mains = new Set<string>();
	for (const i of items) {
		const main = mainCategory(i);
		if (main) mains.add(main);
	}
	return {
		kinds: LIST_KINDS.filter((k) => items.some((i) => i.kind === k)),
		categories: [...mains].sort((a, b) => a.localeCompare(b, 'de')),
		// Transfers without a category have their own tile ("Umbuchungen"), not "without".
		uncategorized: items.some((i) => i.kind !== 'transfer' && !i.category),
		intervals: FILTER_INTERVALS.filter((v) => items.some((i) => i.interval === v))
	};
}

/** Colour of the rhythm mark: the same rhythm always looks the same. */
export const INTERVAL_COLORS: Record<Interval, AccountColor> = {
	weekly: 'green',
	monthly: 'blue',
	quarterly: 'orange',
	semiannual: 'purple',
	yearly: 'red',
	custom: 'teal',
	once: 'gray'
};

/**
 * Category a recurring item without one takes over: that of its latest real booking
 * (entered by hand or imported) that has a category. Null if there is none.
 */
export function latestCategory(
	rows: { bookingDate: string; createdAt: Date; categoryId: string | null }[]
): string | null {
	let best: (typeof rows)[number] | null = null;
	for (const r of rows) {
		if (!r.categoryId) continue;
		if (
			!best ||
			r.bookingDate > best.bookingDate ||
			(r.bookingDate === best.bookingDate && r.createdAt > best.createdAt)
		)
			best = r;
	}
	return best?.categoryId ?? null;
}
