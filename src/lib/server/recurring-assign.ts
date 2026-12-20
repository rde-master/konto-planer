// A booking the import did not recognise is assigned to its recurring item by hand – and
// released again. The assignment fulfils the nearest open due date like an imported row.
import {
	and,
	asc,
	desc,
	eq,
	exists,
	gte,
	ilike,
	inArray,
	isNull,
	lte,
	ne,
	or,
	sql
} from 'drizzle-orm';
import { db } from './db/index.js';
import {
	accounts,
	bookings,
	categories,
	dueItems,
	recurringAliases,
	recurringAmounts,
	recurringItems
} from './db/schema.js';
import { audit, type Actor } from './audit.js';
import { canEditAccount, type Viewer } from './account-rules.js';
import { getAccountFor } from './accounts.js';
import { getBookingFor, type BookingSummary } from './bookings.js';
import { counterSideOf, getRecurringFor } from './recurring.js';
import { fulfilDue, learnAlias, loadContext } from './imports.js';
import { syncDues } from './due.js';
import { adoptCategories } from './recurring-category.js';
import { syncInterest } from './interest.js';
import { syncSettlements } from './credit-cards.js';
import { analyzeRows, sideOf } from '../import-match.js';
import { alias } from 'drizzle-orm/pg-core';
import { canStartRecurring, itemTakesPair, type CounterSide } from '../recurring-from-booking.js';
import { candidateFit, type AssignFilter, type CandidateFit } from '../assign-candidates.js';
import { assignChoices, type AssignOption } from '../assign-options.js';
import { amountOn, intervalLabel } from '../recurring.js';
import { todayBerlin } from '../dates.js';

export class AssignError extends Error {}

/** Real payments of an item that can be released from it again. */
export function canUnassign(b: Pick<BookingSummary, 'source' | 'recurringId' | 'canTag'>): boolean {
	return b.canTag && b.recurringId !== null && (b.source === 'manual' || b.source === 'import');
}

/** Recurring items the booking can be assigned to: on its account, in its direction, active. */
export async function assignOptions(
	booking: Pick<
		BookingSummary,
		'accountId' | 'amount' | 'source' | 'recurringId' | 'canTag' | 'counterparty' | 'purpose'
	> & {
		counterBookingId: string | null;
	},
	/** The other side when the booking is a transfer (`counterSideOf()`). */
	counter: CounterSide | null = null
): Promise<AssignOption[]> {
	if (!booking.canTag || !canStartRecurring(booking, counter)) return [];
	const rows = await db
		.select()
		.from(recurringItems)
		.where(
			and(
				isNull(recurringItems.archivedAt),
				or(
					eq(recurringItems.accountId, booking.accountId),
					eq(recurringItems.targetAccountId, booking.accountId)
				)
			)
		);
	const sign = booking.amount < 0 ? -1 : 1;
	const items = rows.filter(
		(i) => sideOf(i, booking.accountId) === sign && itemTakesPair(i, booking, counter)
	);
	if (!items.length) return [];
	const ids = items.map((i) => i.id);
	const accountIds = [
		...new Set(items.flatMap((i) => [i.accountId, i.targetAccountId ?? i.accountId]))
	];
	const parent = alias(categories, 'parent');
	const [amounts, aliasRows, cats, names] = await Promise.all([
		db
			.select({
				recurringId: recurringAmounts.recurringId,
				amount: recurringAmounts.amount,
				validFrom: recurringAmounts.validFrom
			})
			.from(recurringAmounts)
			.where(inArray(recurringAmounts.recurringId, ids)),
		db
			.select({ recurringId: recurringAliases.recurringId, name: recurringAliases.name })
			.from(recurringAliases)
			.where(inArray(recurringAliases.recurringId, ids)),
		db
			.select({
				id: categories.id,
				color: sql<string | null>`coalesce(${parent.color}, ${categories.color})`
			})
			.from(categories)
			.leftJoin(parent, eq(parent.id, categories.parentId)),
		db
			.select({ id: accounts.id, name: accounts.name })
			.from(accounts)
			.where(inArray(accounts.id, accountIds))
	]);
	const today = todayBerlin();
	const colorOf = new Map(cats.map((c) => [c.id, c.color]));
	const nameOf = new Map(names.map((a) => [a.id, a.name]));
	return assignChoices(
		items.map((i) => {
			const own = amounts.filter((a) => a.recurringId === i.id);
			const rhythm = intervalLabel(i);
			return {
				id: i.id,
				name: i.name,
				counterparty: i.counterparty,
				aliases: aliasRows.filter((a) => a.recurringId === i.id).map((a) => a.name),
				amounts: [...new Set(own.map((a) => a.amount))],
				amount: amountOn(own, today),
				detail:
					i.kind === 'transfer' && i.targetAccountId
						? `${rhythm} · ${nameOf.get(i.accountId) ?? '?'} → ${nameOf.get(i.targetAccountId) ?? '?'}`
						: rhythm,
				color: i.categoryId ? (colorOf.get(i.categoryId) ?? null) : null
			};
		}),
		booking
	);
}

/** Name of the item a real payment belongs to (for the booking page). */
export async function assignedItem(
	booking: Pick<BookingSummary, 'recurringId'>
): Promise<{ id: string; name: string } | null> {
	if (!booking.recurringId) return null;
	const [item] = await db
		.select({ id: recurringItems.id, name: recurringItems.name })
		.from(recurringItems)
		.where(eq(recurringItems.id, booking.recurringId));
	return item ?? null;
}

/**
 * The counter booking of an assigned transfer side is the other side of the same due date (its
 * provisional booking goes). Without a due date in reach both form a booked due date of their own,
 * on the day of the paying side.
 */
async function takeCounter(
	tx: Tx,
	item: { id: string; accountId: string; categoryId: string | null },
	booking: { id: string; accountId: string; bookingDate: string; amount: number },
	counter: CounterSide,
	dueId: string | null
) {
	await tx
		.update(bookings)
		.set({ recurringId: item.id, noRecurring: false, updatedAt: new Date() })
		.where(eq(bookings.id, counter.id));
	const counterKey = counter.accountId === item.accountId ? 'bookingId' : 'targetBookingId';
	if (dueId) {
		const [due] = await tx.select().from(dueItems).where(eq(dueItems.id, dueId));
		const before = due?.[counterKey] ?? null;
		await tx
			.update(dueItems)
			.set({ [counterKey]: counter.id, status: 'booked', updatedAt: new Date() })
			.where(eq(dueItems.id, dueId));
		if (before && before !== counter.id)
			await tx
				.delete(bookings)
				.where(and(eq(bookings.id, before), eq(bookings.source, 'provisional')));
		return;
	}
	const paying = booking.accountId === item.accountId ? booking.id : counter.id;
	const [{ day }] = await tx
		.select({ day: bookings.bookingDate })
		.from(bookings)
		.where(eq(bookings.id, paying));
	await tx.insert(dueItems).values({
		recurringId: item.id,
		dueDate: day,
		bookingDate: day,
		amount: Math.abs(booking.amount),
		status: 'booked',
		bookingId: paying,
		targetBookingId: paying === booking.id ? counter.id : booking.id
	});
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * "Dauerposten zuordnen": the booking belongs to the item from now on. The nearest open due
 * date (±31 days) counts as paid, its provisional booking goes, and the payee's name is
 * remembered for the next import.
 */
export async function assignBooking(
	actor: NonNullable<Actor> & Viewer,
	bookingId: string,
	recurringId: string
): Promise<{ name: string; dueDate: string | null }> {
	const booking = await getBookingFor(actor, bookingId);
	if (!booking) throw new AssignError('Buchung nicht gefunden.');
	// One side of a transfer: both sides become the payment of a transfer item.
	const counter = await counterSideOf(booking.counterBookingId);
	if (!booking.canTag || !canStartRecurring(booking, counter))
		throw new AssignError('Diese Buchung lässt sich keinem Dauerposten zuordnen.');
	const result = await db.transaction(async (tx) => {
		await tx.execute(sql`select id from accounts where id = ${booking.accountId} for update`);
		// The booking as a row of a file: the import's own logic picks the due date.
		const row = {
			line: 1,
			accountIban: '',
			bookingDate: booking.bookingDate,
			valueDate: booking.valueDate,
			counterparty: booking.counterparty,
			counterpartyIban: booking.iban,
			bookingText: booking.bookingText,
			purpose: booking.purpose,
			amount: booking.amount,
			balanceAfter: null,
			note: null,
			bankCategory: null,
			creditorId: booking.creditorId,
			mandateReference: booking.mandateReference,
			checksum: `assign:${booking.id}`,
			assign: recurringId
		};
		const { ctx, itemById } = await loadContext(tx, booking.accountId, [row]);
		const [analyzed] = analyzeRows([row], ctx);
		const match = analyzed.recurring;
		const item = match ? itemById.get(match.id) : undefined;
		if (!match || !item || match.via !== 'manual' || !itemTakesPair(item, booking, counter))
			throw new AssignError('Dieser Dauerposten passt nicht zur Buchung.');
		await tx
			.update(bookings)
			.set({
				recurringId: item.id,
				noRecurring: false,
				categoryId: booking.categoryId ?? item.categoryId,
				updatedAt: new Date()
			})
			.where(eq(bookings.id, booking.id));
		const dueId = match.due
			? await fulfilDue(tx, item, booking.accountId, booking.id, match.due)
			: null;
		if (counter) await takeCounter(tx, item, booking, counter, dueId);
		// A transfer names no payee worth remembering.
		else await learnAlias(tx, actor, item, booking);
		await audit(tx, {
			actor,
			entityType: 'booking',
			action: 'update',
			entityId: booking.id,
			entityLabel: booking.counterparty ?? booking.purpose ?? 'Buchung',
			after: { assignedTo: item.name }
		});
		return { name: item.name, dueDate: match.due?.dueDate ?? null };
	});
	// A transfer item books both sides: a missing other side follows at once.
	if (counter) await syncDues([recurringId]);
	// An item without a category takes that of the booking.
	await adoptCategories();
	// A provisional booking may be gone: balances that depend on it follow.
	await syncInterest([booking.accountId]);
	await syncSettlements();
	return result;
}

/**
 * "Zuordnung lösen": the booking no longer belongs to its item. The due date it paid is open
 * again (and booked provisionally if its day has come).
 */
export async function unassignBooking(
	actor: NonNullable<Actor> & Viewer,
	bookingId: string
): Promise<{ name: string }> {
	const booking = await getBookingFor(actor, bookingId);
	if (!booking) throw new AssignError('Buchung nicht gefunden.');
	if (!canUnassign(booking) || !booking.recurringId)
		throw new AssignError(
			'Diese Buchung gehört zu keinem Dauerposten, von dem sie sich lösen lässt.'
		);
	const recurringId = booking.recurringId;
	// A transfer pair belongs to its item as a whole: both sides are released.
	const counter = await counterSideOf(booking.counterBookingId);
	const released = [
		booking.id,
		...(counter && counter.recurringId === recurringId ? [counter.id] : [])
	];
	const name = await db.transaction(async (tx) => {
		const [item] = await tx
			.select({ id: recurringItems.id, name: recurringItems.name })
			.from(recurringItems)
			.where(eq(recurringItems.id, recurringId));
		const dues = await tx
			.select()
			.from(dueItems)
			.where(
				or(inArray(dueItems.bookingId, released), inArray(dueItems.targetBookingId, released))
			);
		for (const due of dues) {
			const keep = (id: string | null) => (id !== null && !released.includes(id) ? id : null);
			const out = keep(due.bookingId);
			const into = keep(due.targetBookingId);
			// Without a booking on the other side the due date starts over.
			if (out === null && into === null) await tx.delete(dueItems).where(eq(dueItems.id, due.id));
			else
				await tx
					.update(dueItems)
					.set({ bookingId: out, targetBookingId: into, updatedAt: new Date() })
					.where(eq(dueItems.id, due.id));
		}
		await tx
			.update(bookings)
			// Released by hand: the due sync must not take it for the payment again.
			.set({ recurringId: null, noRecurring: true, updatedAt: new Date() })
			.where(inArray(bookings.id, released));
		await audit(tx, {
			actor,
			entityType: 'booking',
			action: 'update',
			entityId: booking.id,
			entityLabel: booking.counterparty ?? booking.purpose ?? 'Buchung',
			after: { unassignedFrom: item?.name ?? '–' }
		});
		return item?.name ?? 'Dauerposten';
	});
	await syncDues([recurringId]);
	return { name };
}

/** Payee names the import knows the item by (learned from assignments by hand). */
export async function listAliases(recurringId: string): Promise<{ id: string; name: string }[]> {
	const rows = await db
		.select({ id: recurringAliases.id, name: recurringAliases.name })
		.from(recurringAliases)
		.where(eq(recurringAliases.recurringId, recurringId));
	return rows.sort((a, b) => a.name.localeCompare(b.name, 'de'));
}

/** Forgets a learned name: the import no longer recognises the item by it. */
export async function removeAlias(
	actor: NonNullable<Actor> & Viewer,
	recurringId: string,
	aliasId: string
) {
	const item = await getRecurringFor(actor, recurringId);
	if (!item) throw new AssignError('Dauerposten nicht gefunden.');
	if (!item.canEdit) throw new AssignError('Du darfst diesen Dauerposten nicht bearbeiten.');
	if (!/^[0-9a-f-]{36}$/i.test(aliasId)) throw new AssignError('Name nicht gefunden.');
	await db.transaction(async (tx) => {
		const [gone] = await tx
			.delete(recurringAliases)
			.where(and(eq(recurringAliases.id, aliasId), eq(recurringAliases.recurringId, item.id)))
			.returning();
		if (!gone) throw new AssignError('Name nicht gefunden.');
		await audit(tx, {
			actor,
			entityType: 'recurring',
			action: 'update',
			entityId: item.id,
			entityLabel: item.name,
			before: { importName: gone.name }
		});
	});
}

export type AssignCandidate = {
	id: string;
	bookingDate: string;
	/** Signed cents. */
	amount: number;
	counterparty: string | null;
	purpose: string | null;
	accountName: string;
	/** Why it is suggested (null: listed among the others). */
	fit: CandidateFit;
};

/** Most bookings looked at for one item; the search narrows down beyond that. */
export const CANDIDATE_LIMIT = 300;

/**
 * "Buchungen suchen und zuordnen": real bookings without an item on the item's account(s), in
 * its direction, that the viewer may edit – those that look like its payments first.
 */
export async function assignCandidates(
	viewer: Viewer,
	item: {
		id: string;
		name: string;
		kind: 'expense' | 'income' | 'transfer';
		accountId: string;
		targetAccountId: string | null;
		counterparty: string | null;
		amounts: { amount: number }[];
	},
	filter: Pick<AssignFilter, 'q' | 'account' | 'from' | 'to' | 'sort'>
): Promise<{
	candidates: AssignCandidate[];
	more: boolean;
	/** The accounts of the item the viewer may assign on, with the direction there. */
	sides: { id: string; name: string; sign: number }[];
}> {
	const text = filter.q;
	// The sides of the item the viewer may book on, with the direction of the money there.
	const sides: { id: string; name: string; sign: number }[] = [];
	for (const id of [item.accountId, item.targetAccountId]) {
		if (!id) continue;
		const account = await getAccountFor(viewer, id);
		const sign = sideOf(item, id);
		if (account && sign !== 0 && canEditAccount(account.level, account.archivedAt !== null))
			sides.push({ id, name: account.name, sign });
	}
	if (!sides.length) return { candidates: [], more: false, sides };
	const chosen = filter.account ? sides.filter((s) => s.id === filter.account) : sides;
	if (!chosen.length) return { candidates: [], more: false, sides };
	const like = `%${text.trim().replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
	// A transfer item also takes a transfer pair between its two accounts (both sides free).
	const counter = alias(bookings, 'counter');
	const pairWith = (other: string | null) =>
		item.kind === 'transfer' && other
			? or(
					isNull(bookings.counterBookingId),
					exists(
						db
							.select({ one: sql`1` })
							.from(counter)
							.where(
								and(
									eq(counter.id, bookings.counterBookingId),
									eq(counter.accountId, other),
									inArray(counter.source, ['manual', 'import']),
									isNull(counter.recurringId)
								)
							)
					)
				)
			: isNull(bookings.counterBookingId);
	const rows = await db
		.select({
			id: bookings.id,
			accountId: bookings.accountId,
			bookingDate: bookings.bookingDate,
			amount: bookings.amount,
			counterparty: bookings.counterparty,
			purpose: bookings.purpose
		})
		.from(bookings)
		.where(
			and(
				inArray(bookings.source, ['manual', 'import']),
				isNull(bookings.recurringId),
				ne(bookings.amount, 0),
				filter.from ? gte(bookings.bookingDate, filter.from) : undefined,
				filter.to ? lte(bookings.bookingDate, filter.to) : undefined,
				or(
					...chosen.map((s) =>
						and(
							eq(bookings.accountId, s.id),
							s.sign < 0 ? sql`${bookings.amount} < 0` : sql`${bookings.amount} > 0`,
							pairWith(s.id === item.accountId ? item.targetAccountId : item.accountId)
						)
					)
				),
				text.trim()
					? or(
							ilike(bookings.counterparty, like),
							ilike(bookings.purpose, like),
							ilike(bookings.bookingText, like)
						)
					: undefined
			)
		)
		// The first CANDIDATE_LIMIT in the chosen order ("Passende zuerst": the newest).
		.orderBy(
			...(filter.sort === 'aelteste'
				? [asc(bookings.bookingDate), asc(bookings.createdAt)]
				: filter.sort === 'betrag'
					? [desc(sql`abs(${bookings.amount})`), desc(bookings.bookingDate)]
					: [desc(bookings.bookingDate), desc(bookings.createdAt)])
		)
		.limit(CANDIDATE_LIMIT + 1);
	const aliases = (await listAliases(item.id)).map((a) => a.name);
	const named = { name: item.name, counterparty: item.counterparty, aliases };
	const amounts = [...new Set(item.amounts.map((a) => a.amount))];
	const accountName = new Map(sides.map((s) => [s.id, s.name]));
	const all = rows.slice(0, CANDIDATE_LIMIT).map(({ accountId, ...r }) => ({
		...r,
		accountName: accountName.get(accountId) ?? '',
		// Transfers carry no payee: only the amount can speak for them.
		fit: candidateFit(
			item.kind === 'transfer' ? { ...named, counterparty: null } : named,
			amounts,
			r
		)
	}));
	return { candidates: all, more: rows.length > CANDIDATE_LIMIT, sides };
}

/**
 * Assigns several bookings to the item, oldest first so that each takes the due date nearest
 * to it. Bookings that no longer fit (changed in the meantime) are left out and counted.
 */
export async function assignMany(
	actor: NonNullable<Actor> & Viewer,
	recurringId: string,
	bookingIds: string[]
): Promise<{ assigned: number; skipped: number; name: string | null }> {
	const ids = [...new Set(bookingIds)].filter((id) => /^[0-9a-f-]{36}$/i.test(id)).slice(0, 200);
	if (!ids.length) throw new AssignError('Bitte mindestens eine Buchung auswählen.');
	const dates = await db
		.select({ id: bookings.id, date: bookings.bookingDate })
		.from(bookings)
		.where(inArray(bookings.id, ids));
	const ordered = dates.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
	let assigned = 0;
	let name: string | null = null;
	for (const { id } of ordered)
		try {
			name = (await assignBooking(actor, id, recurringId)).name;
			assigned++;
		} catch (e) {
			if (!(e instanceof AssignError)) throw e;
			// The other side of a transfer pair chosen before came with it.
			const [now] = await db
				.select({ recurringId: bookings.recurringId })
				.from(bookings)
				.where(eq(bookings.id, id));
			if (now?.recurringId === recurringId) assigned++;
		}
	return { assigned, skipped: ids.length - assigned, name };
}
