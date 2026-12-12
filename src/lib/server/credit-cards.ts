import { and, eq, gte, inArray, isNull, or, sql } from 'drizzle-orm';
import { db } from './db/index.js';
import {
	accounts,
	bookings,
	cardSettlements,
	recurringAmounts,
	recurringItems
} from './db/schema.js';
import { audit, type Actor } from './audit.js';
import { canEditAccount, type Viewer } from './account-rules.js';
import { getAccountFor } from './accounts.js';
import { openPayments, type PlannedItem } from '../due.js';
import {
	pendingSettlements,
	settlementState,
	type CardEvent,
	type Settlement
} from '../credit-card.js';
import { addDays } from '../recurring.js';
import { formatDay, todayBerlin } from '../dates.js';

type Card = typeof accounts.$inferSelect & {
	settlementAccountId: string;
	statementDay: number;
	debitDay: number;
};

/** Active credit cards with a settlement giro account (optionally only those of given accounts). */
async function settledCards(
	accountIds?: string[]
): Promise<{ card: Card; giro: typeof accounts.$inferSelect }[]> {
	const rows = await db
		.select()
		.from(accounts)
		.where(and(eq(accounts.type, 'kreditkarte'), isNull(accounts.archivedAt)));
	const cards = rows.filter(
		(c): c is Card =>
			c.settlementAccountId !== null &&
			c.statementDay !== null &&
			c.debitDay !== null &&
			(!accountIds || accountIds.includes(c.id) || accountIds.includes(c.settlementAccountId))
	);
	if (!cards.length) return [];
	const giros = await db
		.select()
		.from(accounts)
		.where(
			inArray(
				accounts.id,
				cards.map((c) => c.settlementAccountId)
			)
		);
	return cards
		.map((card) => ({ card, giro: giros.find((g) => g.id === card.settlementAccountId)! }))
		.filter((x) => x.giro && x.giro.type === 'giro' && !x.giro.archivedAt);
}

/** Planned payments of the card (its own items and transfers from or to it). */
async function cardItems(cardId: string): Promise<PlannedItem[]> {
	const items = await db
		.select()
		.from(recurringItems)
		.where(
			and(
				isNull(recurringItems.archivedAt),
				or(eq(recurringItems.accountId, cardId), eq(recurringItems.targetAccountId, cardId))
			)
		);
	if (!items.length) return [];
	const amounts = await db
		.select()
		.from(recurringAmounts)
		.where(
			inArray(
				recurringAmounts.recurringId,
				items.map((i) => i.id)
			)
		);
	return items.map((i) => ({
		...i,
		amounts: amounts.filter((a) => a.recurringId === i.id)
	}));
}

/** All movements of a card from its opening date on, plus expected payments up to `until`. */
async function cardEvents(card: Card, today: string, until: string): Promise<CardEvent[]> {
	const [booked, items] = await Promise.all([
		db
			.select({ date: bookings.bookingDate, amount: bookings.amount })
			.from(bookings)
			.where(and(eq(bookings.accountId, card.id), gte(bookings.bookingDate, card.openingDate))),
		cardItems(card.id)
	]);
	const expected =
		until > today
			? openPayments(items, new Set([card.id]), addDays(today, 1), until).map((p) => ({
					date: p.bookingDate,
					amount: p.amount
				}))
			: [];
	return [...booked, ...expected];
}

async function storedStatements(cardId: string): Promise<Set<string>> {
	const rows = await db
		.select({ statementDate: cardSettlements.statementDate })
		.from(cardSettlements)
		.where(eq(cardSettlements.cardAccountId, cardId));
	return new Set(rows.map((r) => r.statementDate));
}

async function pendingFor(card: Card, today: string, until: string): Promise<Settlement[]> {
	const [events, stored] = await Promise.all([
		cardEvents(card, today, until),
		storedStatements(card.id)
	]);
	return pendingSettlements(card, events, stored, until);
}

type StoredRow = typeof cardSettlements.$inferSelect & {
	giroSource: string | null;
	cardSource: string | null;
};

async function storedRows(cardId: string): Promise<StoredRow[]> {
	const rows = await db
		.select()
		.from(cardSettlements)
		.where(eq(cardSettlements.cardAccountId, cardId));
	const ids = rows.flatMap((r) => [r.giroBookingId, r.cardBookingId]).filter((id) => id !== null);
	const sources = ids.length
		? await db
				.select({ id: bookings.id, source: bookings.source })
				.from(bookings)
				.where(inArray(bookings.id, ids))
		: [];
	const sourceOf = new Map(sources.map((b) => [b.id, b.source as string]));
	return rows.map((r) => ({
		...r,
		giroSource: r.giroBookingId ? (sourceOf.get(r.giroBookingId) ?? null) : null,
		cardSource: r.cardBookingId ? (sourceOf.get(r.cardBookingId) ?? null) : null
	}));
}

/** Still computed: nothing to settle, or both bookings untouched (no import replaced one). */
function isOpen(r: StoredRow): boolean {
	// Corrected or deleted by hand: stays as the user left it.
	if (r.amountSet) return false;
	if (!r.giroBookingId && !r.cardBookingId) return r.amount === 0;
	return r.giroSource === 'settlement' && r.cardSource === 'settlement';
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

async function bookSettlement(
	tx: Tx,
	card: Card,
	giro: { id: string; name: string },
	s: Settlement
) {
	const purpose = `Kreditkartenabrechnung vom ${formatDay(s.statementDate)}`;
	const [out] = await tx
		.insert(bookings)
		.values({
			accountId: giro.id,
			bookingDate: s.debitDate,
			amount: -s.amount,
			counterparty: card.name,
			purpose,
			source: 'settlement'
		})
		.returning({ id: bookings.id });
	const [into] = await tx
		.insert(bookings)
		.values({
			accountId: card.id,
			bookingDate: s.debitDate,
			amount: s.amount,
			counterparty: giro.name,
			purpose,
			source: 'settlement',
			counterBookingId: out.id
		})
		.returning({ id: bookings.id });
	await tx.update(bookings).set({ counterBookingId: into.id }).where(eq(bookings.id, out.id));
	return { giroBookingId: out.id, cardBookingId: into.id };
}

/**
 * Books every settlement whose debit day has come: the statement balance moves from the giro
 * account to the card (two linked bookings). Settlements no import has replaced yet follow
 * later card bookings (like provisional bookings). Runs with the due sync and after bookings.
 */
export async function syncSettlements(today = todayBerlin()): Promise<number> {
	let changed = 0;
	for (const { card, giro } of await settledCards()) {
		await db.transaction(async (tx) => {
			await tx.execute(sql`select pg_advisory_xact_lock(hashtext('kontoplaner.card-sync'))`);
			const rows = await storedRows(card.id);
			const open = new Map(rows.filter(isOpen).map((r) => [r.statementDate, r]));
			const openBookings = new Set(
				[...open.values()].map((r) => r.cardBookingId).filter((id) => id !== null)
			);
			const fixed = new Set(rows.filter((r) => !isOpen(r)).map((r) => r.statementDate));
			const booked = await tx
				.select({ id: bookings.id, date: bookings.bookingDate, amount: bookings.amount })
				.from(bookings)
				.where(and(eq(bookings.accountId, card.id), gte(bookings.bookingDate, card.openingDate)));
			const events = booked.filter((b) => !openBookings.has(b.id));
			const due = pendingSettlements(card, events, fixed, today).filter(
				(s) => s.debitDate <= today
			);
			for (const s of due) {
				const current = open.get(s.statementDate);
				if (current && current.amount === s.amount && current.debitDate === s.debitDate) continue;
				if (current) {
					const ids = [current.giroBookingId, current.cardBookingId].filter((id) => id !== null);
					if (ids.length) await tx.delete(bookings).where(inArray(bookings.id, ids));
				}
				const ids = s.amount > 0 ? await bookSettlement(tx, card, giro, s) : null;
				const values = {
					debitDate: s.debitDate,
					amount: s.amount,
					giroBookingId: ids?.giroBookingId ?? null,
					cardBookingId: ids?.cardBookingId ?? null
				};
				if (current)
					await tx.update(cardSettlements).set(values).where(eq(cardSettlements.id, current.id));
				else
					await tx
						.insert(cardSettlements)
						.values({ cardAccountId: card.id, statementDate: s.statementDate, ...values });
				changed++;
				await audit(tx, {
					actor: null,
					entityType: 'account',
					action: 'update',
					entityId: card.id,
					entityLabel: card.name,
					...(current ? { before: { amount: current.amount } } : {}),
					after: {
						cardSettlement: formatDay(s.statementDate),
						amount: s.amount,
						settlementAccount: giro.name
					}
				});
			}
		});
	}
	return changed;
}

export type SettlementEvent = { date: string; amount: number; label: string; cardId: string };

/**
 * Future settlements (debit day after today, up to `until`) as events per account: negative on
 * the giro account, positive on the card.
 */
export async function settlementEvents(
	accountIds: string[],
	today: string,
	until: string
): Promise<Map<string, SettlementEvent[]>> {
	const out = new Map<string, SettlementEvent[]>();
	if (until <= today) return out;
	const add = (id: string, e: SettlementEvent) => out.set(id, [...(out.get(id) ?? []), e]);
	for (const { card, giro } of await settledCards(accountIds)) {
		for (const s of await pendingFor(card, today, until)) {
			if (s.debitDate <= today || s.debitDate > until || !s.amount) continue;
			// "Kreditkarte Kreditkarte" reads oddly when the card is simply called that.
			const label = /kreditkarte/i.test(card.name) ? card.name : `Kreditkarte ${card.name}`;
			add(giro.id, { date: s.debitDate, amount: -s.amount, label, cardId: card.id });
			add(card.id, {
				date: s.debitDate,
				amount: s.amount,
				label: `Abbuchung von ${giro.name}`,
				cardId: card.id
			});
		}
	}
	return out;
}

export type UpcomingPayment = {
	/** Recurring item, or null for a credit card statement (then `cardId` is set). */
	recurringId: string | null;
	cardId: string | null;
	name: string;
	accountId: string;
	dueDate: string;
	bookingDate: string;
	/** Effect on the account: negative = out. */
	amount: number;
};

/**
 * Everything still to come on the given accounts with bank day in [from, to]: the due dates of
 * the recurring items (`openPayments()`) plus the card statements not debited yet – out of the
 * giro account, into the card. Sorted by day. Use this for lists of open payments.
 */
export async function upcomingPayments(
	items: PlannedItem[],
	accountIds: Set<string>,
	from: string,
	to: string,
	today = todayBerlin()
): Promise<UpcomingPayment[]> {
	const planned: UpcomingPayment[] = openPayments(items, accountIds, from, to).map((p) => ({
		...p,
		cardId: null
	}));
	const statements = [...(await settlementEvents([...accountIds], today, to))]
		.filter(([accountId]) => accountIds.has(accountId))
		.flatMap(([accountId, events]) =>
			events
				.filter((e) => e.date >= from)
				.map((e) => ({
					recurringId: null,
					cardId: e.cardId,
					name: e.label,
					accountId,
					dueDate: e.date,
					bookingDate: e.date,
					amount: e.amount
				}))
		);
	return [...planned, ...statements].sort(
		(a, b) => a.bookingDate.localeCompare(b.bookingDate) || a.name.localeCompare(b.name, 'de')
	);
}

/** Next settlements of one card for its account page. */
export async function nextSettlements(cardId: string, today = todayBerlin(), count = 2) {
	const [entry] = await settledCards([cardId]).then((l) => l.filter((x) => x.card.id === cardId));
	if (!entry) return [];
	const pending = await pendingFor(entry.card, today, addDays(today, 70));
	return pending
		.filter((s) => s.debitDate > today)
		.slice(0, count)
		.map((s) => ({ ...s, giroName: entry.giro.name }));
}

// --- a settlement corrected by hand ------------------------------------------------------

export class SettlementError extends Error {}

export type SettlementInfo = {
	id: string;
	cardAccountId: string;
	cardName: string;
	statementDate: string;
	debitDate: string;
	/** Positive cents; 0 = nothing settled. */
	amount: number;
	amountSet: boolean;
	state: ReturnType<typeof settlementState>;
	/** Booking on the card, if it still exists (link from the account page). */
	cardBookingId: string | null;
	/** Editors of the card may correct and delete what the app computed. */
	canEdit: boolean;
	/** Back to the computed amount: only while no side is the bank's own booking. */
	canReset: boolean;
};

function infoOf(r: StoredRow, card: { name: string }, mayEdit: boolean): SettlementInfo {
	const sources = [r.giroSource, r.cardSource].filter((x) => x !== null);
	const computed = sources.filter((x) => x === 'settlement').length;
	const untouched = sources.length === computed;
	// Imports before 0.90 dropped the link of the side they replaced.
	const lost = !r.amountSet && r.amount !== 0 && sources.length < 2 ? 1 : 0;
	return {
		id: r.id,
		cardAccountId: r.cardAccountId,
		cardName: card.name,
		statementDate: r.statementDate,
		debitDate: r.debitDate,
		amount: r.amount,
		amountSet: r.amountSet,
		state: settlementState({
			amount: r.amount,
			amountSet: r.amountSet,
			computedSides: computed,
			bankSides: sources.length - computed + lost
		}),
		cardBookingId: r.cardBookingId,
		canEdit: mayEdit && computed > 0,
		canReset: mayEdit && r.amountSet && (sources.length ? untouched : r.amount === 0)
	};
}

async function mayEditCard(viewer: Viewer, cardId: string): Promise<boolean> {
	const card = await getAccountFor(viewer, cardId);
	return card !== null && canEditAccount(card.level, card.archivedAt !== null);
}

/**
 * The settlement behind a booking (either side). Viewers of the giro account alone see it,
 * too, but only editors of the card may change it.
 */
export async function settlementForBooking(
	viewer: Viewer,
	bookingId: string
): Promise<SettlementInfo | null> {
	const [row] = await db
		.select({ id: cardSettlements.id, cardAccountId: cardSettlements.cardAccountId })
		.from(cardSettlements)
		.where(
			or(eq(cardSettlements.giroBookingId, bookingId), eq(cardSettlements.cardBookingId, bookingId))
		);
	if (!row) return null;
	const [card] = await db
		.select({ name: accounts.name })
		.from(accounts)
		.where(eq(accounts.id, row.cardAccountId));
	const stored = (await storedRows(row.cardAccountId)).find((r) => r.id === row.id);
	if (!card || !stored) return null;
	return infoOf(stored, card, await mayEditCard(viewer, row.cardAccountId));
}

/** The latest stored settlements of a card, newest first (account page). */
export async function recentSettlements(
	viewer: Viewer,
	card: { id: string; name: string },
	count = 6
): Promise<SettlementInfo[]> {
	const mayEdit = await mayEditCard(viewer, card.id);
	return (await storedRows(card.id))
		.sort((a, b) => b.statementDate.localeCompare(a.statementDate))
		.slice(0, count)
		.map((r) => infoOf(r, card, mayEdit));
}

async function requireSettlement(actor: Viewer, id: string) {
	const [row] = /^[0-9a-f-]{36}$/i.test(id)
		? await db.select().from(cardSettlements).where(eq(cardSettlements.id, id))
		: [];
	if (!row || !(await mayEditCard(actor, row.cardAccountId)))
		throw new SettlementError('Abrechnung nicht gefunden.');
	const [card] = await db.select().from(accounts).where(eq(accounts.id, row.cardAccountId));
	const stored = (await storedRows(row.cardAccountId)).find((r) => r.id === row.id)!;
	return { row: stored, card, info: infoOf(stored, card, true) };
}

/** Ids of the bookings the app computed; an archived account among them is read-only. */
async function computedBookings(row: StoredRow): Promise<string[]> {
	const ids = [
		row.giroSource === 'settlement' ? row.giroBookingId : null,
		row.cardSource === 'settlement' ? row.cardBookingId : null
	].filter((x) => x !== null);
	if (!ids.length) return ids;
	const owners = await db
		.select({ archivedAt: accounts.archivedAt })
		.from(bookings)
		.innerJoin(accounts, eq(accounts.id, bookings.accountId))
		.where(inArray(bookings.id, ids));
	if (owners.some((a) => a.archivedAt))
		throw new SettlementError('Das Abrechnungskonto ist archiviert und damit schreibgeschützt.');
	return ids;
}

/**
 * "Abrechnung korrigieren": the amount the bank really debited and the day. Both bookings the
 * app computed follow; the settlement is no longer recomputed. What is left open on the card
 * goes into the next statement.
 */
export async function correctSettlement(
	actor: NonNullable<Actor> & Viewer,
	id: string,
	values: { amount: number; debitDate: string }
) {
	const { row, card, info } = await requireSettlement(actor, id);
	if (!info.canEdit) throw new SettlementError('Diese Abrechnung hat die Bank schon gebucht.');
	await computedBookings(row);
	await db.transaction(async (tx) => {
		const set = { bookingDate: values.debitDate, updatedAt: new Date() };
		if (row.giroBookingId && row.giroSource === 'settlement')
			await tx
				.update(bookings)
				.set({ ...set, amount: -values.amount })
				.where(eq(bookings.id, row.giroBookingId));
		if (row.cardBookingId && row.cardSource === 'settlement')
			await tx
				.update(bookings)
				.set({ ...set, amount: values.amount })
				.where(eq(bookings.id, row.cardBookingId));
		await tx
			.update(cardSettlements)
			.set({ amount: values.amount, debitDate: values.debitDate, amountSet: true })
			.where(eq(cardSettlements.id, id));
		await audit(tx, {
			actor,
			entityType: 'account',
			action: 'update',
			entityId: card.id,
			entityLabel: card.name,
			before: { amount: row.amount, debitDate: row.debitDate },
			after: {
				cardSettlement: formatDay(row.statementDate),
				amount: values.amount,
				debitDate: values.debitDate
			}
		});
	});
	await syncSettlements();
}

/**
 * "Abrechnung löschen": the bookings the app computed go (a side the bank booked stays), and
 * the app does not book this statement again. The card keeps what was not paid.
 */
export async function deleteSettlement(actor: NonNullable<Actor> & Viewer, id: string) {
	const { row, card, info } = await requireSettlement(actor, id);
	if (!info.canEdit) throw new SettlementError('Diese Abrechnung hat die Bank schon gebucht.');
	const own = await computedBookings(row);
	// Nothing of the bank involved: the statement counts as not settled at all.
	const alone = own.length === [row.giroSource, row.cardSource].filter((x) => x !== null).length;
	await db.transaction(async (tx) => {
		await tx.delete(bookings).where(inArray(bookings.id, own));
		await tx
			.update(cardSettlements)
			.set({ amountSet: true, ...(alone ? { amount: 0 } : {}) })
			.where(eq(cardSettlements.id, id));
		await audit(tx, {
			actor,
			entityType: 'account',
			action: 'update',
			entityId: card.id,
			entityLabel: card.name,
			before: { amount: row.amount },
			after: { cardSettlement: formatDay(row.statementDate), settlementDeleted: true }
		});
	});
	await syncSettlements();
	return { cardAccountId: card.id };
}

/** "Wieder berechnen": the app computes and books the settlement again. */
export async function resetSettlement(actor: NonNullable<Actor> & Viewer, id: string) {
	const { row, card, info } = await requireSettlement(actor, id);
	if (!info.canReset) throw new SettlementError('Diese Abrechnung lässt sich nicht neu berechnen.');
	await db.transaction(async (tx) => {
		await tx.update(cardSettlements).set({ amountSet: false }).where(eq(cardSettlements.id, id));
		await audit(tx, {
			actor,
			entityType: 'account',
			action: 'update',
			entityId: card.id,
			entityLabel: card.name,
			after: { cardSettlement: formatDay(row.statementDate), settlementComputed: true }
		});
	});
	await syncSettlements();
}
