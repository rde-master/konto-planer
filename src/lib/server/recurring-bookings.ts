// The bookings of a recurring item (tab "Buchungen" on its page): real payments and the
// provisional ones, with the mark of the reconciliation with the bank. A transfer always shows
// both sides – also the one on an account the viewer cannot open (only date, amount, account
// name and mark; the transfer itself names both accounts already).
import { and, desc, eq, inArray, or, sql } from 'drizzle-orm';
import { db } from './db/index.js';
import { accounts, bookings } from './db/schema.js';
import { listAccountsFor } from './accounts.js';
import { importPeriods } from './reconcile.js';
import { bankState, type BankState } from '../reconcile.js';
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
	/** All bookings of the item that are shown, and their sum. */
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
	if (!ids.length) return { rows: [], count: 0, sum: 0 };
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
				accountId: bookings.accountId
			})
			.from(bookings)
			.where(where)
			.orderBy(
				desc(bookings.bookingDate),
				// The paying side of a transfer first.
				desc(sql`${bookings.accountId} = ${item.accountId}`),
				desc(bookings.createdAt)
			)
			.limit(limit),
		db
			.select({
				count: sql<number>`count(*)::int`,
				sum: sql<string | null>`sum(${bookings.amount})`
			})
			.from(bookings)
			.where(where),
		importPeriods(ids)
	]);
	return {
		rows: rows.map(({ accountId, checksum, ...r }) => {
			const account = byId.get(accountId);
			const linked = seen.has(accountId);
			return {
				...r,
				counterparty: linked ? r.counterparty : null,
				purpose: linked ? r.purpose : null,
				accountName: account?.name ?? '',
				bank: account
					? bankState(
							{ checksum, bookingDate: r.bookingDate, source: r.source },
							periods.get(accountId) ?? [],
							account.openingDate
						)
					: null,
				linked,
				side: transfer ? (accountId === item.accountId ? 'out' : 'in') : null
			};
		}),
		count: total?.count ?? 0,
		sum: Number(total?.sum ?? 0)
	};
}
