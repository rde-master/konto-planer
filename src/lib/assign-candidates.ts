// "Buchungen suchen und zuordnen" on a recurring item: which bookings without an item look
// like its payments, and what a row shows.
import { rowNamesItem } from './import-match.js';
import { payeeLabel } from './payee-name.js';
import { paymentService, serviceMerchant } from './payment-service.js';

type Named = { name: string; counterparty: string | null; aliases?: string[] };
type BookingLike = { amount: number; counterparty: string | null; purpose: string | null };

/** Why a booking is suggested: it names the item, or it has one of the item's amounts. */
export type CandidateFit = 'name' | 'amount' | null;

/**
 * Whether the booking looks like a payment of the item. `amounts` are the item's amounts over
 * time (positive cents). The name counts before the amount.
 */
export function candidateFit(item: Named, amounts: number[], b: BookingLike): CandidateFit {
	if (rowNamesItem(item, b)) return 'name';
	return amounts.includes(Math.abs(b.amount)) ? 'amount' : null;
}

/**
 * Title of a booking in the list: the payee – for a purchase through PayPal the merchant with
 * the service behind it –, otherwise the purpose.
 */
export function candidateTitle(b: Pick<BookingLike, 'counterparty' | 'purpose'>): string {
	const merchant = serviceMerchant(b);
	if (merchant) return `${payeeLabel(merchant)} · ${paymentService(b.counterparty)}`;
	return b.counterparty ?? b.purpose ?? 'Buchung';
}

export const FIT_LABELS: Record<Exclude<CandidateFit, null>, string> = {
	name: 'Name passt',
	amount: 'gleicher Betrag'
};

// Filters and order of "Buchungen zuordnen" (in the address, so that back and reload keep them).

/** Which bookings: all, only those that look like the item's payments, or only the rest. */
export type AssignShow = 'alle' | 'passend' | 'weitere';
/** Order: suggestions first (two sections), newest, oldest, largest amount. */
export type AssignSort = 'passend' | 'neueste' | 'aelteste' | 'betrag';

export type AssignFilter = {
	/** Search text (payee, purpose, booking text). */
	q: string;
	/** One account of the item (a transfer has two), null = all. */
	account: string | null;
	/** Booking day from / to (inclusive), null = open. */
	from: string | null;
	to: string | null;
	show: AssignShow;
	sort: AssignSort;
};

export const ASSIGN_SHOW: { value: AssignShow; label: string }[] = [
	{ value: 'alle', label: 'Alle' },
	{ value: 'passend', label: 'Passend' },
	{ value: 'weitere', label: 'Weitere' }
];

export const ASSIGN_SORT: { value: AssignSort; label: string }[] = [
	{ value: 'passend', label: 'Passende zuerst' },
	{ value: 'neueste', label: 'Neueste zuerst' },
	{ value: 'aelteste', label: 'Älteste zuerst' },
	{ value: 'betrag', label: 'Größter Betrag' }
];

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const day = (v: string | null) => (v && DAY.test(v) && !Number.isNaN(Date.parse(v)) ? v : null);

/** The filter from the address; anything unknown falls back to the default. */
export function parseAssignFilter(params: URLSearchParams): AssignFilter {
	const show = params.get('zeigen');
	const sort = params.get('sortierung');
	const account = params.get('konto');
	let from = day(params.get('von'));
	let to = day(params.get('bis'));
	if (from && to && from > to) [from, to] = [to, from];
	return {
		q: (params.get('q') ?? '').trim().slice(0, 100),
		account: account && UUID.test(account) ? account : null,
		from,
		to,
		show: ASSIGN_SHOW.some((s) => s.value === show) ? (show as AssignShow) : 'alle',
		sort: ASSIGN_SORT.some((s) => s.value === sort) ? (sort as AssignSort) : 'passend'
	};
}

/** Query string of a filter ('' or '?…'), only what differs from the default. */
export function assignQuery(f: AssignFilter): string {
	const p = new URLSearchParams();
	if (f.q) p.set('q', f.q);
	if (f.account) p.set('konto', f.account);
	if (f.from) p.set('von', f.from);
	if (f.to) p.set('bis', f.to);
	if (f.show !== 'alle') p.set('zeigen', f.show);
	if (f.sort !== 'passend') p.set('sortierung', f.sort);
	const s = p.toString();
	return s ? `?${s}` : '';
}

/** Whether anything narrows the list (the page offers "Filter zurücksetzen"). */
export function isAssignFiltered(f: AssignFilter): boolean {
	return !!(f.q || f.account || f.from || f.to || f.show !== 'alle');
}

type Arrangeable = { id: string; bookingDate: string; amount: number; fit: CandidateFit };

/**
 * The candidates as the page shows them: `show` narrows them down; with the order "Passende
 * zuerst" they come in two sections (fitting, others – each newest first), otherwise in one
 * list (`all`) in the chosen order. Counts are of the whole list, before `show`.
 */
export function arrangeCandidates<C extends Arrangeable>(
	list: C[],
	f: Pick<AssignFilter, 'show' | 'sort'>
): {
	suggested: C[];
	others: C[];
	all: C[] | null;
	counts: { all: number; fitting: number; others: number };
} {
	const fitting = list.filter((c) => c.fit !== null).length;
	const counts = { all: list.length, fitting, others: list.length - fitting };
	const shown = list.filter((c) =>
		f.show === 'passend' ? c.fit !== null : f.show === 'weitere' ? c.fit === null : true
	);
	const newest = (a: C, b: C) =>
		b.bookingDate.localeCompare(a.bookingDate) || a.id.localeCompare(b.id);
	if (f.sort === 'passend') {
		const sorted = [...shown].sort(newest);
		return {
			suggested: sorted.filter((c) => c.fit !== null),
			others: sorted.filter((c) => c.fit === null),
			all: null,
			counts
		};
	}
	const order: Record<Exclude<AssignSort, 'passend'>, (a: C, b: C) => number> = {
		neueste: newest,
		aelteste: (a, b) => a.bookingDate.localeCompare(b.bookingDate) || a.id.localeCompare(b.id),
		betrag: (a, b) => Math.abs(b.amount) - Math.abs(a.amount) || newest(a, b)
	};
	return { suggested: [], others: [], all: [...shown].sort(order[f.sort]), counts };
}

/** Sum of the selected candidates (signed cents). */
export function selectionSum(list: { id: string; amount: number }[], ids: string[]): number {
	const chosen = new Set(ids);
	return list.reduce((sum, c) => (chosen.has(c.id) ? sum + c.amount : sum), 0);
}
