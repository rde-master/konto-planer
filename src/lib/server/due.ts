import { and, asc, desc, eq, gte, inArray, isNull, lte, ne, or, sql } from 'drizzle-orm';
import { onItemSide } from '../recurring-convert.js';
import { db } from './db/index.js';
import {
	accounts,
	bookings,
	dueItems,
	recurringAliases,
	recurringAmounts,
	recurringItems,
	type DueItem,
	type RecurringItem
} from './db/schema.js';
import { adoptCategories } from './recurring-category.js';
import { audit, type Actor } from './audit.js';
import type { Viewer } from './account-rules.js';
import { getRecurringFor } from './recurring.js';
import { duesUntil, reconcileDues, type ExpectedDue } from '../due.js';
import { PAID_NAMED_WINDOW, paidBy } from '../import-match.js';
import { addDays } from '../recurring.js';
import { todayBerlin } from '../dates.js';
import { isValidDate } from './recurring-rules.js';
import { syncInterest } from './interest.js';
import { syncSettlements } from './credit-cards.js';
import { syncGoals } from './goals.js';
import { purgeExpired } from './trash.js';
import { runNotifications } from './notify.js';
import { runMonthlyReports } from './monthly-report.js';
import { pushHaSensors } from './api.js';
import { trackJob } from './jobs.js';
import { isDemo } from './demo-mode.js';
import { nightlyDemoReset } from './demo.js';
import { syncWebLogos } from './web-logos.js';

export class DueError extends Error {}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Signed amounts of a due item: on the paying account and (transfers) on the receiving one. */
function signed(item: Pick<RecurringItem, 'kind'>, amount: number) {
	return item.kind === 'income' ? amount : -amount;
}

/** Booking fields that follow the recurring item (a transfer's category on both sides). */
function bookingFields(item: RecurringItem) {
	return {
		counterparty: item.counterparty,
		purpose: item.name,
		categoryId: item.categoryId
	};
}

async function createBookings(
	tx: Tx,
	item: RecurringItem,
	due: { bookingDate: string; amount: number }
): Promise<{ bookingId: string; targetBookingId: string | null }> {
	const common = {
		...bookingFields(item),
		bookingDate: due.bookingDate,
		source: 'provisional' as const,
		recurringId: item.id
	};
	const [source] = await tx
		.insert(bookings)
		.values({ ...common, accountId: item.accountId, amount: signed(item, due.amount) })
		.returning({ id: bookings.id });
	let targetBookingId: string | null = null;
	if (item.kind === 'transfer' && item.targetAccountId) {
		const [target] = await tx
			.insert(bookings)
			.values({ ...common, accountId: item.targetAccountId, amount: due.amount })
			.returning({ id: bookings.id });
		targetBookingId = target.id;
	}
	return { bookingId: source.id, targetBookingId };
}

async function deleteBookingsOf(tx: Tx, rows: Pick<DueItem, 'bookingId' | 'targetBookingId'>[]) {
	const ids = rows.flatMap((r) => [r.bookingId, r.targetBookingId]).filter((id) => id !== null);
	if (ids.length)
		await tx
			.delete(bookings)
			.where(and(inArray(bookings.id, ids), eq(bookings.source, 'provisional')));
}

/** Brings the bookings of provisional due items in line with the item and the due item. */
async function refreshBookings(tx: Tx, item: RecurringItem, rows: DueItem[]) {
	const ids = rows.flatMap((r) => [r.bookingId, r.targetBookingId]).filter((id) => id !== null);
	if (!ids.length) return;
	const current = new Map(
		(await tx.select().from(bookings).where(inArray(bookings.id, ids))).map((b) => [b.id, b])
	);
	const fields = bookingFields(item);
	for (const row of rows) {
		for (const [id, accountId, amount] of [
			[row.bookingId, item.accountId, signed(item, row.amount)],
			[row.targetBookingId, item.targetAccountId, row.amount]
		] as const) {
			const b = id ? current.get(id) : undefined;
			// A side already confirmed by an import is left alone.
			if (!b || !accountId || b.source !== 'provisional') continue;
			const wanted = { ...fields, accountId, amount, bookingDate: row.bookingDate };
			const differs = (Object.keys(wanted) as (keyof typeof wanted)[]).some(
				(k) => b[k] !== wanted[k]
			);
			if (differs)
				await tx
					.update(bookings)
					.set({ ...wanted, updatedAt: new Date() })
					.where(eq(bookings.id, b.id));
		}
	}
}

/**
 * Due items booked provisionally although the real payment is on the account already (the item
 * was created after the import, or the payment was entered by hand): the real booking takes
 * the place of the provisional one and the due item counts as booked – like in an import.
 * Bookings released by hand (`noRecurring`) are never taken. Returns the number of bookings.
 */
/**
 * Releases real bookings of a transfer item that run the wrong way on their account (a debit on
 * the receiving account, a credit on the paying one, or another account) – they were assigned
 * when the item was an expense or income. Their due items lose that side; a due item without any
 * booking goes (the sync plans it again). Returns the number of released bookings.
 */
async function releaseWrongSides(tx: Tx, item: RecurringItem): Promise<number> {
	const wrong = (
		await tx
			.select({
				id: bookings.id,
				accountId: bookings.accountId,
				amount: bookings.amount,
				counterparty: bookings.counterparty,
				purpose: bookings.purpose
			})
			.from(bookings)
			.where(and(eq(bookings.recurringId, item.id), inArray(bookings.source, ['manual', 'import'])))
	).filter((b) => !onItemSide(b, item));
	if (!wrong.length) return 0;
	const ids = wrong.map((b) => b.id);
	await tx
		.update(bookings)
		.set({ recurringId: null, updatedAt: new Date() })
		.where(inArray(bookings.id, ids));
	const rows = await tx
		.select()
		.from(dueItems)
		.where(or(inArray(dueItems.bookingId, ids), inArray(dueItems.targetBookingId, ids)));
	for (const row of rows) {
		const keep = (id: string | null) => (id !== null && !ids.includes(id) ? id : null);
		const out = keep(row.bookingId);
		const into = keep(row.targetBookingId);
		if (out === null && into === null) await tx.delete(dueItems).where(eq(dueItems.id, row.id));
		else
			await tx
				.update(dueItems)
				.set({ bookingId: out, targetBookingId: into, updatedAt: new Date() })
				.where(eq(dueItems.id, row.id));
	}
	for (const b of wrong)
		await audit(tx, {
			actor: null,
			entityType: 'booking',
			action: 'update',
			entityId: b.id,
			entityLabel: b.counterparty ?? b.purpose ?? 'Buchung',
			after: { unassignedFrom: item.name }
		});
	return wrong.length;
}

/** Account of each counter booking that is a real booking without an item (others are left out). */
async function freeCounters(tx: Tx, ids: string[]): Promise<Map<string, string>> {
	if (!ids.length) return new Map();
	const rows = await tx
		.select({ id: bookings.id, accountId: bookings.accountId })
		.from(bookings)
		.where(
			and(
				inArray(bookings.id, ids),
				inArray(bookings.source, ['manual', 'import']),
				isNull(bookings.recurringId)
			)
		);
	return new Map(rows.map((r) => [r.id, r.accountId]));
}

async function adoptPaid(tx: Tx, item: RecurringItem, rows: DueItem[]): Promise<number> {
	const sides = rows
		.flatMap((row) => [
			{
				row,
				key: 'bookingId' as const,
				bookingId: row.bookingId,
				accountId: item.accountId,
				amount: signed(item, row.amount)
			},
			{
				row,
				key: 'targetBookingId' as const,
				bookingId: row.targetBookingId,
				accountId: item.kind === 'transfer' ? item.targetAccountId : null,
				amount: row.amount
			}
		])
		.filter((s) => s.bookingId !== null && s.accountId !== null)
		.sort((a, b) => a.row.bookingDate.localeCompare(b.row.bookingDate));
	if (!sides.length) return 0;
	const dates = sides.map((s) => s.row.bookingDate);
	const transfer = item.kind === 'transfer';
	const found = await tx
		.select({
			id: bookings.id,
			accountId: bookings.accountId,
			date: bookings.bookingDate,
			amount: bookings.amount,
			counterparty: bookings.counterparty,
			purpose: bookings.purpose,
			iban: bookings.iban,
			mandateReference: bookings.mandateReference,
			categoryId: bookings.categoryId,
			counterBookingId: bookings.counterBookingId
		})
		.from(bookings)
		.where(
			and(
				inArray(bookings.accountId, [...new Set(sides.map((s) => s.accountId!))]),
				inArray(bookings.source, ['manual', 'import']),
				isNull(bookings.recurringId),
				// A transfer item also takes a transfer booked without it (by hand, or by the
				// import at the IBAN of an own account) – checked against its accounts below.
				transfer ? undefined : isNull(bookings.counterBookingId),
				eq(bookings.noRecurring, false),
				gte(bookings.bookingDate, addDays(dates[0], -PAID_NAMED_WINDOW)),
				lte(bookings.bookingDate, addDays(dates.at(-1)!, PAID_NAMED_WINDOW))
			)
		);
	const pairAccount = await freeCounters(
		tx,
		found.map((b) => b.counterBookingId).filter((id) => id !== null)
	);
	const free = found
		.map((b) => ({
			...b,
			pairAccountId: b.counterBookingId ? (pairAccount.get(b.counterBookingId) ?? '') : null
		}))
		// The other side belongs to an item already (or is no real booking): not this pair.
		.filter((b) => b.pairAccountId !== '');
	if (!free.length) return 0;
	const provisional = new Set(
		(
			await tx
				.select({ id: bookings.id })
				.from(bookings)
				.where(
					and(
						inArray(
							bookings.id,
							sides.map((s) => s.bookingId!)
						),
						eq(bookings.source, 'provisional')
					)
				)
		).map((b) => b.id)
	);
	const aliases = (
		await tx
			.select({ name: recurringAliases.name })
			.from(recurringAliases)
			.where(eq(recurringAliases.recurringId, item.id))
	).map((a) => a.name);
	let adopted = 0;
	const done = new Set<(typeof sides)[number]>();
	const take = async (side: (typeof sides)[number], paid: (typeof free)[number]) => {
		done.add(side);
		free.splice(free.indexOf(paid), 1);
		await tx
			.update(bookings)
			.set({
				recurringId: item.id,
				categoryId: paid.categoryId ?? item.categoryId,
				updatedAt: new Date()
			})
			.where(eq(bookings.id, paid.id));
		await tx
			.update(dueItems)
			.set({ [side.key]: paid.id, status: 'booked', updatedAt: new Date() })
			.where(eq(dueItems.id, side.row.id));
		await tx
			.delete(bookings)
			.where(and(eq(bookings.id, side.bookingId!), eq(bookings.source, 'provisional')));
		await audit(tx, {
			actor: null,
			entityType: 'booking',
			action: 'update',
			entityId: paid.id,
			entityLabel: paid.counterparty ?? paid.purpose ?? 'Buchung',
			after: { assignedTo: item.name }
		});
		adopted++;
	};
	for (const side of sides) {
		if (done.has(side) || !provisional.has(side.bookingId!)) continue;
		const paid = paidBy(
			{ ...item, aliases },
			{
				accountId: side.accountId!,
				amount: side.amount,
				date: side.row.bookingDate,
				otherAccountId: !transfer
					? null
					: side.key === 'bookingId'
						? item.targetAccountId
						: item.accountId
			},
			free
		);
		if (!paid) continue;
		await take(side, paid);
		// One side of a transfer pair: its counter booking is the other side of the same due.
		const counter = paid.counterBookingId
			? free.find((b) => b.id === paid.counterBookingId)
			: undefined;
		const opposite = sides.find(
			(s) => s.row === side.row && s !== side && !done.has(s) && provisional.has(s.bookingId!)
		);
		if (counter && opposite && counter.accountId === opposite.accountId)
			await take(opposite, counter);
	}
	return adopted;
}

/**
 * Provisionally books every due item that reached its bank day, from the latest of the item's
 * start and the opening date of its accounts. Runs at start, hourly and after changes; items or
 * accounts that are archived stay as they are. Pass ids to sync only those items.
 */
export async function syncDues(ids?: string[], today = todayBerlin()): Promise<number> {
	// Items without a category take that of their bookings (before provisional bookings follow).
	await adoptCategories();
	const changed = await syncDueItems(ids, today);
	// Savings goals transfer on the due days of their payments.
	await syncGoals(today);
	// Credit card statements are debited from their giro accounts.
	await syncSettlements(today);
	// Transfers into and out of savings accounts change their interest.
	await syncInterest(undefined, today);
	return changed;
}

async function syncDueItems(ids: string[] | undefined, today: string): Promise<number> {
	return db.transaction(async (tx) => {
		await tx.execute(sql`select pg_advisory_xact_lock(hashtext('kontoplaner.due-sync'))`);
		const items = await tx
			.select()
			.from(recurringItems)
			.where(
				and(
					isNull(recurringItems.archivedAt),
					ids ? inArray(recurringItems.id, ids.length ? ids : ['']) : undefined
				)
			);
		if (!items.length) return 0;
		const itemIds = items.map((i) => i.id);
		const accountRows = await tx
			.select({
				id: accounts.id,
				openingDate: accounts.openingDate,
				archivedAt: accounts.archivedAt
			})
			.from(accounts);
		const accountById = new Map(accountRows.map((a) => [a.id, a]));
		let changed = 0;
		// A transfer's receiving account only receives: a debit there is no payment of it (and a
		// credit on the paying account neither) – before the due items are planned.
		for (const item of items) {
			const writable = [item.accountId, item.targetAccountId]
				.filter((id) => id !== null)
				.every((id) => accountById.get(id)?.archivedAt === null);
			if (item.kind === 'transfer' && writable) changed += await releaseWrongSides(tx, item);
		}
		const [amountRows, dueRows] = await Promise.all([
			tx.select().from(recurringAmounts).where(inArray(recurringAmounts.recurringId, itemIds)),
			tx.select().from(dueItems).where(inArray(dueItems.recurringId, itemIds))
		]);
		for (const item of items) {
			const affected = [item.accountId, item.targetAccountId]
				.filter((id) => id !== null)
				.map((id) => accountById.get(id));
			if (affected.some((a) => !a || a.archivedAt !== null)) continue;
			const opening = affected
				.map((a) => a!.openingDate)
				.sort()
				.at(0)!;
			const from = item.startDate > opening ? item.startDate : opening;
			const amounts = amountRows.filter((a) => a.recurringId === item.id);
			const expected = duesUntil(item, amounts, from, today);
			const existing = dueRows.filter((d) => d.recurringId === item.id);
			const plan = reconcileDues(expected, existing);

			const removed = existing.filter((d) => plan.remove.includes(d.id));
			await deleteBookingsOf(tx, removed);
			if (removed.length)
				await tx.delete(dueItems).where(
					inArray(
						dueItems.id,
						removed.map((d) => d.id)
					)
				);
			for (const u of plan.update)
				await tx
					.update(dueItems)
					.set({ bookingDate: u.bookingDate, amount: u.amount, updatedAt: new Date() })
					.where(eq(dueItems.id, u.id));
			for (const c of plan.create) await createDue(tx, item, c);

			// A transfer books both accounts – also where only one side was booked so far.
			const transfer = item.kind === 'transfer' && item.targetAccountId !== null;
			if (transfer) changed += await fillTransferSides(tx, item, accountById);
			// Transfers: a due item booked by one account's import keeps a provisional other side.
			const provisional = await tx
				.select()
				.from(dueItems)
				.where(
					and(
						eq(dueItems.recurringId, item.id),
						transfer ? ne(dueItems.status, 'skipped') : eq(dueItems.status, 'provisional')
					)
				);
			await refreshBookings(tx, item, provisional);
			// A real payment that is there already replaces the provisional booking.
			const adopted = provisional.length ? await adoptPaid(tx, item, provisional) : 0;
			changed += adopted;
			// An adopted side of a transfer brings its counter booking: that is the other side.
			if (transfer && adopted) changed += await fillTransferSides(tx, item, accountById);

			const count = plan.create.length + plan.update.length + plan.remove.length;
			if (count) {
				changed += count;
				await audit(tx, {
					actor: null,
					entityType: 'recurring',
					action: 'due_sync',
					entityId: item.id,
					entityLabel: item.name,
					after: {
						dueCreated: plan.create.length,
						dueUpdated: plan.update.length,
						dueRemoved: plan.remove.length
					}
				});
			}
		}
		return changed;
	});
}

/**
 * A transfer moves money on both accounts, so each due item needs a booking on both sides. One
 * side can be missing: the other account's import booked a due date that was not stored yet, a
 * booked expense became a transfer, an undone import. The missing side is booked provisionally
 * (not before the opening date of its account – it would not count there anyway); provisional
 * bookings of the item that no due item points to any more go. Returns the number of changes.
 */
async function fillTransferSides(
	tx: Tx,
	item: RecurringItem,
	accountById: Map<string, { openingDate: string; archivedAt: Date | null } | undefined>
): Promise<number> {
	const target = item.targetAccountId!;
	const changed = await attachPayments(tx, item);
	const rows = await tx.select().from(dueItems).where(eq(dueItems.recurringId, item.id));
	const referenced = new Set(
		rows.flatMap((r) => [r.bookingId, r.targetBookingId]).filter((id) => id !== null)
	);
	const stray = (
		await tx
			.select({ id: bookings.id })
			.from(bookings)
			.where(and(eq(bookings.recurringId, item.id), eq(bookings.source, 'provisional')))
	)
		.map((b) => b.id)
		.filter((id) => !referenced.has(id));
	if (stray.length) await tx.delete(bookings).where(inArray(bookings.id, stray));
	let count = changed + stray.length;
	const ids = rows.flatMap((r) => [r.bookingId, r.targetBookingId]).filter((id) => id !== null);
	const sourceOf = new Map(
		ids.length
			? (
					await tx
						.select({ id: bookings.id, source: bookings.source })
						.from(bookings)
						.where(inArray(bookings.id, ids))
				).map((b) => [b.id, b.source])
			: []
	);
	const real = (id: string | null) =>
		id !== null && sourceOf.has(id) && sourceOf.get(id) !== 'provisional';
	for (const row of rows) {
		if (row.status === 'skipped') continue;
		// One side real, the other missing or only provisional: the bank's booking on the other
		// account may be there already. One side provisional, the other missing: book it as well.
		// Both provisional is the plain open due item; both missing means nothing was booked
		// (like any other item whose booking is gone).
		const paying = real(row.bookingId);
		const receiving = real(row.targetBookingId);
		let source: boolean;
		if (paying !== receiving) source = receiving;
		else if (!paying && (row.bookingId === null) !== (row.targetBookingId === null))
			source = row.bookingId === null;
		else continue;
		const side = source ? 'bookingId' : 'targetBookingId';
		const present = source ? row.targetBookingId : row.bookingId;
		const current = row[side];
		if (present === null) continue;
		const accountId = source ? item.accountId : target;
		const account = accountById.get(accountId);
		if (!account || account.archivedAt !== null) continue;
		const amount = source ? signed(item, row.amount) : row.amount;
		// The other side is there already: the counter booking of this one (a transfer marked by
		// hand or by the import) or a real payment of exactly the amount around the day – also
		// before the opening date of its account (imported history), where it does not count.
		if (real(present)) {
			const found = await otherSide(tx, present, accountId, amount);
			if (found && !referenced.has(found)) {
				const [taken] = await tx
					.update(bookings)
					.set({
						recurringId: item.id,
						categoryId: sql`coalesce(${bookings.categoryId}, ${item.categoryId})`,
						updatedAt: new Date()
					})
					.where(eq(bookings.id, found))
					.returning({ counterparty: bookings.counterparty, purpose: bookings.purpose });
				await tx
					.update(dueItems)
					.set({ [side]: found, updatedAt: new Date() })
					.where(eq(dueItems.id, row.id));
				count += await relinkCounter(tx, present, found);
				// The provisional booking that stood in for it goes.
				if (current !== null)
					await tx
						.delete(bookings)
						.where(and(eq(bookings.id, current), eq(bookings.source, 'provisional')));
				await audit(tx, {
					actor: null,
					entityType: 'booking',
					action: 'update',
					entityId: found,
					entityLabel: taken?.counterparty ?? taken?.purpose ?? 'Buchung',
					after: { assignedTo: item.name }
				});
				referenced.add(found);
				count++;
				continue;
			}
		}
		// A provisional side stays; a missing one is booked provisionally – not before the
		// opening date of its account (it would not count there anyway).
		if (current !== null || row.bookingDate < account.openingDate) continue;
		const [booking] = await tx
			.insert(bookings)
			.values({
				...bookingFields(item),
				bookingDate: row.bookingDate,
				source: 'provisional',
				recurringId: item.id,
				accountId,
				amount
			})
			.returning({ id: bookings.id });
		await tx
			.update(dueItems)
			.set({ [source ? 'bookingId' : 'targetBookingId']: booking.id, updatedAt: new Date() })
			.where(eq(dueItems.id, row.id));
		count++;
	}
	return count;
}

/**
 * `present` (the paying or receiving bank row) and `found` (its other side) are one transfer.
 * Was `found` linked to a counter booking the import of its account created on the account of
 * `present` (because the bank's row there was too far away), that counter booking duplicates
 * `present`: it goes, and both rows are linked. Returns the number of changes.
 */
async function relinkCounter(tx: Tx, present: string, found: string): Promise<number> {
	const [a, b] = await Promise.all([
		tx.select().from(bookings).where(eq(bookings.id, present)),
		tx.select().from(bookings).where(eq(bookings.id, found))
	]);
	const row = a[0];
	const other = b[0];
	if (!row || !other || !other.counterBookingId || other.counterBookingId === present) return 0;
	const [stale] = await tx.select().from(bookings).where(eq(bookings.id, other.counterBookingId));
	const duplicate =
		stale &&
		stale.accountId === row.accountId &&
		stale.amount === row.amount &&
		stale.source === 'import' &&
		stale.checksum === null &&
		stale.recurringId === null &&
		Math.abs(Date.parse(stale.bookingDate) - Date.parse(row.bookingDate)) <=
			OTHER_SIDE_WINDOW * 86_400_000;
	// Linked to a real booking of its own: not ours to change.
	if (!duplicate) return 0;
	await tx.delete(bookings).where(eq(bookings.id, stale.id));
	await audit(tx, {
		actor: null,
		entityType: 'booking',
		action: 'delete',
		entityId: stale.id,
		entityLabel: stale.counterparty ?? stale.purpose ?? 'Buchung',
		before: { amount: stale.amount, bookingDate: stale.bookingDate, replacedBy: row.id }
	});
	// The bank's two rows are the transfer now.
	if (row.counterBookingId === null)
		await tx.update(bookings).set({ counterBookingId: found }).where(eq(bookings.id, present));
	await tx.update(bookings).set({ counterBookingId: present }).where(eq(bookings.id, found));
	return 2;
}

/** Days the bank's booking on the other account may lie from the paying one (weekends, banks). */
const OTHER_SIDE_WINDOW = 7;

/**
 * The real booking on `accountId` that is the other side of the real booking `presentId`: its
 * counter booking, else a payment of exactly `amount` within ±7 days of it that belongs to no
 * recurring item (and was not released from one by hand) – one linked to it first, then the
 * nearest. Null = none.
 */
async function otherSide(
	tx: Tx,
	presentId: string,
	accountId: string,
	amount: number
): Promise<string | null> {
	const [own] = await tx
		.select({ counterBookingId: bookings.counterBookingId, bookingDate: bookings.bookingDate })
		.from(bookings)
		.where(eq(bookings.id, presentId));
	if (!own) return null;
	if (own.counterBookingId) {
		const [counter] = await tx
			.select({ id: bookings.id, amount: bookings.amount })
			.from(bookings)
			.where(
				and(
					eq(bookings.id, own.counterBookingId),
					eq(bookings.accountId, accountId),
					ne(bookings.source, 'provisional')
				)
			);
		// Only in the direction of that side (a debit is never the receiving side).
		if (counter && Math.sign(counter.amount) === Math.sign(amount)) return counter.id;
	}
	const day = own.bookingDate;
	const candidates = await tx
		.select({
			id: bookings.id,
			bookingDate: bookings.bookingDate,
			counterBookingId: bookings.counterBookingId
		})
		.from(bookings)
		.where(
			and(
				eq(bookings.accountId, accountId),
				eq(bookings.amount, amount),
				inArray(bookings.source, ['manual', 'import']),
				isNull(bookings.recurringId),
				eq(bookings.noRecurring, false),
				gte(bookings.bookingDate, addDays(day, -OTHER_SIDE_WINDOW)),
				lte(bookings.bookingDate, addDays(day, OTHER_SIDE_WINDOW))
			)
		);
	const distance = (d: string) => Math.abs(Date.parse(d) - Date.parse(day));
	candidates.sort(
		(a, b) =>
			Number(b.counterBookingId === presentId) - Number(a.counterBookingId === presentId) ||
			distance(a.bookingDate) - distance(b.bookingDate)
	);
	return candidates[0]?.id ?? null;
}

/**
 * Real payments of a transfer that no due item knows (the import linked earlier payments when
 * it suggested the item, an expense with history became a transfer, a booking was assigned by
 * hand) get a booked due item of their own on their booking day – so `fillTransferSides()` finds
 * their other side: a counter booking, a real payment there (`adoptPaid()`) or a provisional one.
 * Payments in the wrong direction are released before (`releaseWrongSides()`).
 */
async function attachPayments(tx: Tx, item: RecurringItem): Promise<number> {
	const target = item.targetAccountId!;
	const dues = await tx.select().from(dueItems).where(eq(dueItems.recurringId, item.id));
	const referenced = new Set(
		dues.flatMap((r) => [r.bookingId, r.targetBookingId]).filter((id) => id !== null)
	);
	const taken = new Set(dues.map((d) => d.dueDate));
	const payments = (
		await tx
			.select({
				id: bookings.id,
				accountId: bookings.accountId,
				amount: bookings.amount,
				bookingDate: bookings.bookingDate
			})
			.from(bookings)
			.where(
				and(
					eq(bookings.recurringId, item.id),
					inArray(bookings.source, ['manual', 'import']),
					inArray(bookings.accountId, [item.accountId, target])
				)
			)
			.orderBy(asc(bookings.bookingDate))
	).filter(
		(b) =>
			!referenced.has(b.id) &&
			(b.accountId === item.accountId ? b.amount < 0 : b.amount > 0) &&
			!taken.has(b.bookingDate)
	);
	for (const b of payments) {
		if (taken.has(b.bookingDate)) continue;
		taken.add(b.bookingDate);
		await tx.insert(dueItems).values({
			recurringId: item.id,
			dueDate: b.bookingDate,
			bookingDate: b.bookingDate,
			amount: Math.abs(b.amount),
			status: 'booked',
			[b.accountId === item.accountId ? 'bookingId' : 'targetBookingId']: b.id
		});
	}
	return payments.length;
}

async function createDue(tx: Tx, item: RecurringItem, due: ExpectedDue) {
	const ids = await createBookings(tx, item, due);
	await tx.insert(dueItems).values({
		recurringId: item.id,
		dueDate: due.dueDate,
		bookingDate: due.bookingDate,
		amount: due.amount,
		...ids
	});
}

/** Removes provisional bookings and due items of an item (before deleting it). */
export async function deleteDuesOf(tx: Tx, recurringId: string) {
	const rows = await tx.select().from(dueItems).where(eq(dueItems.recurringId, recurringId));
	await deleteBookingsOf(tx, rows);
	await tx.delete(dueItems).where(eq(dueItems.recurringId, recurringId));
}

let timer: ReturnType<typeof setInterval> | undefined;

/** Background job: sync at start and every hour (the day changes at midnight in Berlin). */
export function startDueScheduler() {
	if (timer) return;
	const run = () => {
		void trackJob('dues', () => syncDues());
		void trackJob('notifications', () => runNotifications());
		void trackJob('monthly_report', () => runMonthlyReports());
		void trackJob('ha_sensors', () => pushHaSensors());
		void trackJob('trash', () => purgeExpired());
		if (isDemo()) void trackJob('demo_reset', () => nightlyDemoReset());
		void trackJob('web_logos', () => syncWebLogos());
	};
	void run();
	timer = setInterval(() => void run(), 60 * 60 * 1000);
	timer.unref?.();
}

// --- due items of one booking and their actions ----------------------------------------

export type DueInfo = DueItem & {
	recurringName: string;
	kind: RecurringItem['kind'];
	/** May skip, move or change the amount (manage right on the recurring item). */
	canManage: boolean;
};

/** The due item behind a provisional booking, or null. */
export async function dueForBooking(viewer: Viewer, bookingId: string): Promise<DueInfo | null> {
	const [row] = await db
		.select()
		.from(dueItems)
		.where(or(eq(dueItems.bookingId, bookingId), eq(dueItems.targetBookingId, bookingId)));
	if (!row) return null;
	return withRights(viewer, row);
}

async function withRights(viewer: Viewer, row: DueItem): Promise<DueInfo | null> {
	const item = await getRecurringFor(viewer, row.recurringId);
	if (!item) return null;
	return { ...row, recurringName: item.name, kind: item.kind, canManage: item.canManage };
}

/** Latest stored due items of a recurring item, newest first. */
export async function recentDues(recurringId: string, limit = 6): Promise<DueItem[]> {
	return db
		.select()
		.from(dueItems)
		.where(eq(dueItems.recurringId, recurringId))
		.orderBy(desc(dueItems.dueDate))
		.limit(limit);
}

async function requireManageable(viewer: Viewer, id: string) {
	const [row] = await db.select().from(dueItems).where(eq(dueItems.id, id));
	const due = row ? await withRights(viewer, row) : null;
	if (!due) throw new DueError('Fälligkeit nicht gefunden.');
	if (!due.canManage) throw new DueError('Du darfst diese Fälligkeit nicht ändern.');
	const [item] = await db
		.select()
		.from(recurringItems)
		.where(eq(recurringItems.id, due.recurringId));
	return { due, item };
}

function label(due: DueInfo) {
	return due.recurringName;
}

/** "Zurücknehmen": the due item counts as skipped; its provisional bookings disappear. */
export async function skipDue(actor: NonNullable<Actor> & Viewer, id: string) {
	const { due } = await requireManageable(actor, id);
	if (due.status !== 'provisional')
		throw new DueError('Nur vorläufige Buchungen lassen sich zurücknehmen.');
	await db.transaction(async (tx) => {
		await deleteBookingsOf(tx, [due]);
		await tx
			.update(dueItems)
			.set({ status: 'skipped', bookingId: null, targetBookingId: null, updatedAt: new Date() })
			.where(eq(dueItems.id, id));
		await audit(tx, {
			actor,
			entityType: 'booking',
			action: 'skip',
			entityId: id,
			entityLabel: label(due),
			before: { dueDate: due.dueDate, bookingDate: due.bookingDate, amount: due.amount }
		});
	});
}

/** Undoes "Zurücknehmen": books the due item provisionally again. */
export async function restoreDue(actor: NonNullable<Actor> & Viewer, id: string) {
	const { due, item } = await requireManageable(actor, id);
	if (due.status !== 'skipped') throw new DueError('Die Fälligkeit ist nicht zurückgenommen.');
	await db.transaction(async (tx) => {
		const ids = await createBookings(tx, item, due);
		await tx
			.update(dueItems)
			.set({ status: 'provisional', ...ids, updatedAt: new Date() })
			.where(eq(dueItems.id, id));
		await audit(tx, {
			actor,
			entityType: 'booking',
			action: 'restore',
			entityId: id,
			entityLabel: label(due),
			after: { dueDate: due.dueDate, bookingDate: due.bookingDate, amount: due.amount }
		});
	});
}

/** Changes date and/or amount of a provisional due item by hand ("Verschieben", "Betrag anpassen"). */
export async function changeDue(
	actor: NonNullable<Actor> & Viewer,
	id: string,
	change: { bookingDate?: string; amount?: number }
) {
	const { due, item } = await requireManageable(actor, id);
	if (due.status !== 'provisional')
		throw new DueError('Nur vorläufige Buchungen lassen sich ändern.');
	if (change.bookingDate !== undefined && !isValidDate(change.bookingDate))
		throw new DueError('Bitte ein Datum wählen.');
	if (change.amount !== undefined && !(change.amount > 0))
		throw new DueError('Bitte einen Betrag größer 0 eingeben.');
	const next = {
		bookingDate: change.bookingDate ?? due.bookingDate,
		amount: change.amount ?? due.amount
	};
	if (next.bookingDate === due.bookingDate && next.amount === due.amount) return;
	await db.transaction(async (tx) => {
		const [row] = await tx
			.update(dueItems)
			.set({
				...next,
				moved: due.moved || next.bookingDate !== due.bookingDate,
				amountSet: due.amountSet || next.amount !== due.amount,
				updatedAt: new Date()
			})
			.where(eq(dueItems.id, id))
			.returning();
		await refreshBookings(tx, item, [row]);
		const before: Record<string, unknown> = {};
		const after: Record<string, unknown> = {};
		if (next.bookingDate !== due.bookingDate) {
			before.bookingDate = due.bookingDate;
			after.bookingDate = next.bookingDate;
		}
		if (next.amount !== due.amount) {
			before.amount = due.amount;
			after.amount = next.amount;
		}
		await audit(tx, {
			actor,
			entityType: 'booking',
			action: 'update',
			entityId: due.bookingId ?? id,
			entityLabel: label(due),
			before,
			after
		});
	});
}

/** Stored due items of the given items in a date range (for upcoming lists). */
export async function storedDues(itemIds: string[], from: string) {
	if (!itemIds.length) return [];
	return db
		.select()
		.from(dueItems)
		.where(and(inArray(dueItems.recurringId, itemIds), sql`${dueItems.bookingDate} >= ${from}`))
		.orderBy(asc(dueItems.bookingDate));
}
