// The bookings of a recurring item (tab "Buchungen" on its page): real payments and the
// provisional ones, with the mark of the reconciliation with the bank. A transfer always shows
// both sides – also the one on an account the viewer cannot open (only date, amount, account
// name and mark; the transfer itself names both accounts already).
import { and, desc, eq, inArray, or, sql } from 'drizzle-orm';
import { db } from './db/index.js';
import { accounts, bookings, dueItems } from './db/schema.js';
import { listAccountsFor } from './accounts.js';
import { importPeriods } from './reconcile.js';
import { bankState, type BankState } from '../reconcile.js';
import { transferPairs, type TransferPair } from '../transfer-pairs.js';
import type { Viewer } from './account-rules.js';

export type ItemBooking = {
	id: string;
	bookingDate: string;
	/** Signed cents. */
	amount: number;
	source: string;
	counterparty: string | null;
	purpose: string | null;
	accountName: string;
	/** Green check, red cross or question mark (`bankState()`), null = no mark. */
	bank: BankState;
	/** The viewer may open the booking (its account is one they see). */
	linked: boolean;
	/** Transfers: the paying (`out`) or receiving (`in`) side; null for other items. */
	side: 'out' | 'in' | null;
};

export type ItemBookings = {
	/** Newest first (a transfer's paying side before its receiving one), at most `limit`. */
	rows: ItemBooking[];
	/** Transfers: the bookings side by side (`transferPairs()`), at most `limit`; else null. */
	pairs: TransferPair<ItemBooking>[] | null;
	/** All bookings of the item that are shown (transfers: all pairs), and their sum. */
	count: number;
	sum: number;
};

export const ITEM_BOOKINGS_LIMIT = 200;

type ItemRef = {
	id: string;
	kind: string;
	accountId: string;
	targetAccountId: string | null;
};

export async function itemBookings(
	viewer: Viewer,
	item: ItemRef,
	limit = ITEM_BOOKINGS_LIMIT
): Promise<ItemBookings> {
	const visible = await listAccountsFor(viewer);
	const seen = new Set(visible.map((a) => a.id));
	const transfer = item.kind === 'transfer' && item.targetAccountId !== null;
	const sides = transfer ? [item.accountId, item.targetAccountId!] : [];
	const ids = [...new Set([...seen, ...sides])];
	if (!ids.length) return { rows: [], pairs: null, count: 0, sum: 0 };
	const hidden = ids.filter((id) => !seen.has(id));
	const known = [
		...visible,
		...(hidden.length
			? await db
					.select({ id: accounts.id, name: accounts.name, openingDate: accounts.openingDate })
					.from(accounts)
					.where(inArray(accounts.id, hidden))
			: [])
	];
	const byId = new Map(known.map((a) => [a.id, a]));
	const where = and(
		eq(bookings.recurringId, item.id),
		transfer
			? or(eq(bookings.accountId, item.accountId), eq(bookings.accountId, item.targetAccountId!))
			: inArray(bookings.accountId, ids)
	);
	const [rows, [total], periods] = await Promise.all([
		db
			.select({
				id: bookings.id,
				bookingDate: bookings.bookingDate,
				amount: bookings.amount,
				source: bookings.source,
				counterparty: bookings.counterparty,
				purpose: bookings.purpose,
				checksum: bookings.checksum,
				accountId: bookings.accountId,
				counterBookingId: bookings.counterBookingId
			})
			.from(bookings)
			.where(where)
			.orderBy(
				desc(bookings.bookingDate),
				// The paying side of a transfer first.
				desc(sql`${bookings.accountId} = ${item.accountId}`),
				desc(bookings.createdAt)
			)
			// A transfer has two bookings per payment; all of them for the pairs.
			.limit(transfer ? 10 * limit : limit),
		db
			.select({
				count: sql<number>`count(*)::int`,
				sum: sql<string | null>`sum(${bookings.amount})`
			})
			.from(bookings)
			.where(where),
		importPeriods(ids)
	]);
	const shown = rows.map(({ checksum, counterBookingId, ...r }) => {
		const account = byId.get(r.accountId);
		const linked = seen.has(r.accountId);
		const row: ItemBooking & { accountId: string; counterBookingId: string | null } = {
			...r,
			counterBookingId,
			counterparty: linked ? r.counterparty : null,
			purpose: linked ? r.purpose : null,
			accountName: account?.name ?? '',
			bank: account
				? bankState(
						{ checksum, bookingDate: r.bookingDate, source: r.source },
						periods.get(r.accountId) ?? [],
						account.openingDate
					)
				: null,
			linked,
			side: transfer ? (r.accountId === item.accountId ? 'out' : 'in') : null
		};
		return row;
	});
	const strip = (r: (typeof shown)[number]): ItemBooking => {
		const copy: Partial<typeof r> = { ...r };
		delete copy.accountId;
		delete copy.counterBookingId;
		return copy as ItemBooking;
	};
	if (!transfer)
		return {
			rows: shown.map(strip),
			pairs: null,
			count: total?.count ?? 0,
			sum: Number(total?.sum ?? 0)
		};
	const dues = await db
		.select({
			id: dueItems.id,
			bookingId: dueItems.bookingId,
			targetBookingId: dueItems.targetBookingId
		})
		.from(dueItems)
		.where(eq(dueItems.recurringId, item.id));
	const pairs = transferPairs(shown, dues, item.accountId);
	return {
		rows: shown.slice(0, limit).map(strip),
		pairs: pairs.slice(0, limit).map((p) => ({
			...p,
			out: p.out && strip(p.out),
			in: p.in && strip(p.in)
		})),
		count: pairs.length,
		sum: Number(total?.sum ?? 0)
	};
}
