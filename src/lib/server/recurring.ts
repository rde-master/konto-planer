import { and, asc, desc, eq, inArray, isNull, ne, or } from 'drizzle-orm';
import { db } from './db/index.js';
import {
	accounts,
	bookings,
	categories,
	contracts,
	dueItems,
	loans,
	recurringAmounts,
	recurringItems,
	savingsGoals,
	users,
	type ContractRow,
	type RecurringAmount,
	type RecurringItem
} from './db/schema.js';
import { audit, type Actor } from './audit.js';
import { diff } from './audit-rules.js';
import { canEditAccount, type AccessLevel, type Viewer } from './account-rules.js';
import { getAccountFor, listAccountsFor, type AccountWithLevel } from './accounts.js';
import { categoryInfo } from './categories.js';
import { deleteDuesOf, syncDues } from './due.js';
import { snapshotRecurring, toTrash, trashFiles } from './trash.js';
import { canManageItem, type RecurringValues } from './recurring-rules.js';
import { addDays, amountOn, intervalLabel, nextDue, type AmountEntry } from '../recurring.js';
import { todayBerlin } from '../dates.js';
import { canStartRecurring, isFirstPayment, type CounterSide } from '../recurring-from-booking.js';
import { planConversion } from '../recurring-convert.js';
import { endDateAfterSave, periodLabel, renewalLabel, type Contract } from '../contracts.js';

export class RecurringError extends Error {}

type Executor = Pick<typeof db, 'select'>;
/** `level` null: the viewer cannot see the account; only its name is shown. */
type AccountInfo = Pick<AccountWithLevel, 'id' | 'name' | 'color' | 'type' | 'archivedAt'> & {
	level: AccessLevel | null;
};

export type RecurringSummary = RecurringItem & {
	/** Source account (for transfers the paying one). */
	account: AccountInfo;
	/** Receiving account of a transfer. */
	targetAccount: AccountInfo | null;
	category: { name: string; color: string | null; parentName: string | null } | null;
	/** Contract data of a cancellable expense. */
	contract: Contract | null;
	amount: number | null;
	/** Amount history, oldest first (for planned changes). */
	amounts: AmountEntry[];
	nextDue: string | null;
	canEdit: boolean;
	canManage: boolean;
};

export type RecurringDetail = Omit<RecurringSummary, 'amounts'> & {
	amounts: RecurringAmount[];
	createdByName: string | null;
};

function isUniqueViolation(e: unknown): boolean {
	const err = e as { code?: string; cause?: { code?: string } };
	return err?.code === '23505' || err?.cause?.code === '23505';
}

/**
 * May archive, restore and delete: edit right on the non-archived account; for a transfer on
 * its source or its target account, and its creator keeps the right (`canManageItem()`).
 */
function itemManageable(
	viewer: Viewer,
	account: AccountInfo,
	target: AccountInfo | null,
	item: Pick<RecurringItem, 'kind' | 'createdBy'>
) {
	return canManageItem(viewer.id, item, account, target);
}

/** Editable: manageable and the item itself not archived. */
function itemEditable(
	viewer: Viewer,
	account: AccountInfo,
	target: AccountInfo | null,
	item: Pick<RecurringItem, 'kind' | 'createdBy' | 'archivedAt'>
) {
	return item.archivedAt === null && itemManageable(viewer, account, target, item);
}

/** Accounts by id with the viewer's level; accounts the viewer cannot see get level null. */
async function accountInfos(visible: AccountWithLevel[], ids: string[]) {
	const byId = new Map<string, AccountInfo>(visible.map((a) => [a.id, a]));
	const missing = [...new Set(ids)].filter((id) => !byId.has(id));
	if (missing.length) {
		const rows = await db
			.select({
				id: accounts.id,
				name: accounts.name,
				color: accounts.color,
				type: accounts.type,
				archivedAt: accounts.archivedAt
			})
			.from(accounts)
			.where(inArray(accounts.id, missing));
		// Only the name of a foreign account is shown.
		for (const a of rows) byId.set(a.id, { ...a, color: 'gray', level: null });
	}
	return byId;
}

export function toContract(row: ContractRow): Contract {
	return {
		termEnd: row.termEnd,
		noticeEvery: row.noticeEvery,
		noticeUnit: row.noticeUnit,
		renewal: row.renewal,
		renewalMonths: row.renewalMonths,
		leadDays: row.leadDays,
		cancelledOn: row.cancelledOn,
		cancelName: row.cancelName,
		cancelStreet: row.cancelStreet,
		cancelPostalCode: row.cancelPostalCode,
		cancelCity: row.cancelCity,
		cancelEmail: row.cancelEmail
	};
}

async function contractsOf(executor: Executor, ids: string[]) {
	if (!ids.length) return new Map<string, Contract>();
	const rows = await executor.select().from(contracts).where(inArray(contracts.recurringId, ids));
	return new Map(rows.map((r) => [r.recurringId, toContract(r)]));
}

/**
 * All recurring items on accounts the viewer may see, with current amount and next due date.
 * Transfers also appear for viewers of the target account only.
 */
export async function listRecurringFor(viewer: Viewer): Promise<RecurringSummary[]> {
	const visible = await listAccountsFor(viewer);
	if (!visible.length) return [];
	const visibleIds = visible.map((a) => a.id);
	const items = await db
		.select()
		.from(recurringItems)
		.where(
			or(
				inArray(recurringItems.accountId, visibleIds),
				inArray(recurringItems.targetAccountId, visibleIds)
			)
		)
		.orderBy(asc(recurringItems.name));
	if (!items.length) return [];
	const accountById = await accountInfos(
		visible,
		items.flatMap((i) => [i.accountId, i.targetAccountId ?? i.accountId])
	);
	const amounts = await db
		.select()
		.from(recurringAmounts)
		.where(
			inArray(
				recurringAmounts.recurringId,
				items.map((i) => i.id)
			)
		);
	const category = await categoryInfo(db);
	const contractById = await contractsOf(
		db,
		items.map((i) => i.id)
	);
	const today = todayBerlin();
	return items.map((item) => {
		const account = accountById.get(item.accountId)!;
		const target = item.targetAccountId ? accountById.get(item.targetAccountId)! : null;
		const history = amounts
			.filter((a) => a.recurringId === item.id)
			.map(({ amount, validFrom }) => ({ amount, validFrom }))
			.sort((a, b) => a.validFrom.localeCompare(b.validFrom));
		return {
			...item,
			account,
			targetAccount: target,
			category: category(item.categoryId),
			contract: contractById.get(item.id) ?? null,
			amount: amountOn(history, today),
			amounts: history,
			nextDue: item.archivedAt ? null : nextDue(item, today),
			canEdit: itemEditable(viewer, account, target, item),
			canManage: itemManageable(viewer, account, target, item)
		};
	});
}

/**
 * The item if the viewer may see its account (for transfers: source or target account),
 * otherwise null (callers answer 404).
 */
export async function getRecurringFor(viewer: Viewer, id: string): Promise<RecurringDetail | null> {
	if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
	const [item] = await db.select().from(recurringItems).where(eq(recurringItems.id, id));
	if (!item) return null;
	const [source, target] = await Promise.all([
		getAccountFor(viewer, item.accountId),
		item.targetAccountId ? getAccountFor(viewer, item.targetAccountId) : null
	]);
	if (!source && !target) return null;
	const byId = await accountInfos(
		[source, target].filter((a) => a !== null),
		[item.accountId, item.targetAccountId ?? item.accountId]
	);
	const account = byId.get(item.accountId)!;
	const targetAccount = item.targetAccountId ? byId.get(item.targetAccountId)! : null;
	const amounts = await db
		.select()
		.from(recurringAmounts)
		.where(eq(recurringAmounts.recurringId, id))
		.orderBy(desc(recurringAmounts.validFrom));
	let createdByName: string | null = null;
	if (item.createdBy) {
		const [u] = await db
			.select({ name: users.name })
			.from(users)
			.where(eq(users.id, item.createdBy));
		createdByName = u?.name ?? null;
	}
	const category = await categoryInfo(db);
	const contract = (await contractsOf(db, [item.id])).get(item.id) ?? null;
	const today = todayBerlin();
	return {
		...item,
		account,
		targetAccount,
		category: category(item.categoryId),
		contract,
		amount: amountOn(amounts, today),
		nextDue: item.archivedAt ? null : nextDue(item, today),
		canEdit: itemEditable(viewer, account, targetAccount, item),
		canManage: itemManageable(viewer, account, targetAccount, item),
		amounts,
		createdByName
	};
}

/**
 * Accounts the user may add recurring items to: edit right, not archived. Income and expenses
 * only on giro accounts (`type`), transfers also from savings accounts.
 */
export async function accountsForNewItems(viewer: Viewer) {
	const all = await listAccountsFor(viewer);
	return all.filter((a) => canEditAccount(a.level, a.archivedAt !== null));
}

/**
 * Possible transfer targets – and sources, when the user may edit the other account: every
 * active account of the app, shown by name only.
 */
export async function transferTargets(): Promise<{ id: string; name: string }[]> {
	return db
		.select({ id: accounts.id, name: accounts.name })
		.from(accounts)
		.where(isNull(accounts.archivedAt))
		.orderBy(asc(accounts.name));
}

/**
 * Whether real bookings reference the item; such items are archived instead of deleted.
 * Provisional bookings are derived and deleted with the item.
 */
export async function recurringHasData(recurringId: string): Promise<boolean> {
	const [row] = await db
		.select({ id: bookings.id })
		.from(bookings)
		.where(and(eq(bookings.recurringId, recurringId), ne(bookings.source, 'provisional')))
		.limit(1);
	return row !== undefined;
}

/** Audit view of an item: references by name, interval as text. */
async function accountName(executor: Executor, id: string | null) {
	if (!id) return null;
	const [a] = await executor
		.select({ name: accounts.name })
		.from(accounts)
		.where(eq(accounts.id, id));
	return a?.name ?? null;
}

/** Cancellation address on one line for the audit log. */
function addressText(c: Contract): string | null {
	const city = [c.cancelPostalCode, c.cancelCity].filter(Boolean).join(' ');
	const text = [c.cancelName, c.cancelStreet, city, c.cancelEmail].filter(Boolean).join(', ');
	return text || null;
}

/** Contract fields as shown in the audit log; only for expenses. */
function contractAudit(kind: RecurringValues['kind'], c: Contract | null) {
	if (kind !== 'expense') return {};
	return {
		contract: c !== null,
		termEnd: c?.termEnd ?? null,
		notice: c ? periodLabel(c.noticeEvery, c.noticeUnit) : null,
		renewal: c ? renewalLabel(c) : null,
		leadDays: c?.leadDays ?? null,
		cancelledOn: c?.cancelledOn ?? null,
		cancelAddress: c ? addressText(c) : null
	};
}

async function auditFields(executor: Executor, v: RecurringValues, c: Contract | null = null) {
	let category: string | null = null;
	if (v.categoryId) {
		const [c] = await executor
			.select({ name: categories.name })
			.from(categories)
			.where(eq(categories.id, v.categoryId));
		category = c?.name ?? null;
	}
	return {
		account: await accountName(executor, v.accountId),
		kind: v.kind,
		targetAccount: await accountName(executor, v.targetAccountId),
		name: v.name,
		altName: v.altName,
		counterparty: v.counterparty,
		iban: v.iban,
		mandateReference: v.mandateReference,
		creditorId: v.creditorId,
		category,
		interval: intervalLabel(v),
		startDate: v.startDate,
		endDate: v.endDate,
		variable: v.variable,
		isSalary: v.isSalary,
		paymentMethod: v.paymentMethod,
		customerNumber: v.customerNumber,
		note: v.note,
		...contractAudit(v.kind, c)
	};
}

/** Stores (or removes) the contract row of an item. */
async function saveContract(
	tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
	recurringId: string,
	contract: Contract | null
) {
	if (!contract) {
		await tx.delete(contracts).where(eq(contracts.recurringId, recurringId));
		return;
	}
	await tx
		.insert(contracts)
		.values({ recurringId, ...contract })
		.onConflictDoUpdate({
			target: contracts.recurringId,
			set: { ...contract, updatedAt: new Date() }
		});
}

function valuesOf(item: RecurringItem): RecurringValues {
	return {
		accountId: item.accountId,
		kind: item.kind,
		targetAccountId: item.targetAccountId,
		name: item.name,
		altName: item.altName,
		counterparty: item.counterparty,
		iban: item.iban,
		mandateReference: item.mandateReference,
		creditorId: item.creditorId,
		categoryId: item.categoryId,
		interval: item.interval,
		customEvery: item.customEvery,
		customUnit: item.customUnit,
		startDate: item.startDate,
		endDate: item.endDate,
		variable: item.variable,
		isSalary: item.isSalary,
		paymentMethod: item.paymentMethod,
		customerNumber: item.customerNumber,
		note: item.note
	};
}

/**
 * Income and expenses need edit right on their (giro) account; a transfer needs it on its source
 * or its target, and the source must be active (the viewer may not see it).
 */
async function requireEditableAccount(viewer: Viewer, values: RecurringValues) {
	const editable = (a: AccountWithLevel | null) =>
		a !== null && canEditAccount(a.level, a.archivedAt !== null);
	const account = await getAccountFor(viewer, values.accountId);
	if (values.kind === 'transfer') {
		const [source] = await db
			.select({ archivedAt: accounts.archivedAt })
			.from(accounts)
			.where(eq(accounts.id, values.accountId));
		if (!source || source.archivedAt) throw new RecurringError('Bitte ein anderes Konto wählen.');
		const target = values.targetAccountId
			? await getAccountFor(viewer, values.targetAccountId)
			: null;
		if (!editable(account) && !editable(target))
			throw new RecurringError(
				'Du brauchst das Recht „bearbeiten“ auf dem Konto, von dem oder auf das umgebucht wird.'
			);
		return;
	}
	if (!account || account.type === 'sparbuch' || !editable(account))
		throw new RecurringError('Auf diesem Konto darfst du keine Dauerposten anlegen.');
}

/** The target must exist and be active; the viewer needs no access to it. */
async function requireTarget(executor: Executor, values: RecurringValues, currentTarget?: string) {
	if (values.kind !== 'transfer') return;
	if (!values.targetAccountId || values.targetAccountId === values.accountId)
		throw new RecurringError('Bitte ein anderes Zielkonto wählen.');
	if (values.targetAccountId === currentTarget) return;
	const [target] = await executor
		.select({ archivedAt: accounts.archivedAt })
		.from(accounts)
		.where(eq(accounts.id, values.targetAccountId));
	if (!target || target.archivedAt) throw new RecurringError('Bitte ein Zielkonto wählen.');
}

export async function requireEditable(viewer: Viewer, id: string) {
	const item = await getRecurringFor(viewer, id);
	if (!item) throw new RecurringError('Dauerposten nicht gefunden.');
	if (!item.canEdit) throw new RecurringError('Du darfst diesen Dauerposten nicht bearbeiten.');
	return item;
}

export async function createRecurring(
	actor: NonNullable<Actor> & Viewer,
	input: RecurringValues,
	amount: number,
	contract: Contract | null = null,
	/** "Dauerposten daraus machen": this booking becomes the item's first payment. */
	fromBookingId?: string
): Promise<string> {
	const values = { ...input, endDate: endDateAfterSave(input.endDate, contract, null) };
	await requireEditableAccount(actor, values);
	await requireTarget(db, values);
	const id = await db.transaction(async (tx) => {
		const [created] = await tx
			.insert(recurringItems)
			.values({ ...values, createdBy: actor.id })
			.returning();
		await tx
			.insert(recurringAmounts)
			.values({ recurringId: created.id, amount, validFrom: values.startDate });
		await saveContract(tx, created.id, contract);
		await audit(tx, {
			actor,
			entityType: 'recurring',
			action: 'create',
			entityId: created.id,
			entityLabel: created.name,
			after: { ...(await auditFields(tx, values, contract)), amount }
		});
		if (fromBookingId) await linkFirstPayment(tx, actor, created, fromBookingId);
		return created.id;
	});
	await syncDues([id]);
	return id;
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** The other side of a transfer booking (`counter_booking_id`), null without one. */
export async function counterSideOf(
	counterBookingId: string | null,
	conn: Pick<typeof db, 'select'> = db
): Promise<CounterSide | null> {
	if (!counterBookingId) return null;
	const [row] = await conn
		.select({
			id: bookings.id,
			accountId: bookings.accountId,
			source: bookings.source,
			recurringId: bookings.recurringId,
			counterparty: bookings.counterparty,
			purpose: bookings.purpose
		})
		.from(bookings)
		.where(eq(bookings.id, counterBookingId));
	return row ?? null;
}

/**
 * Links an existing booking to a new item. If the first due date lies close to the booking, the
 * booking counts as its payment (a booked due item), so the sync books nothing twice.
 */
async function linkFirstPayment(
	tx: Tx,
	actor: NonNullable<Actor>,
	item: RecurringItem,
	bookingId: string
) {
	const [booking] = await tx.select().from(bookings).where(eq(bookings.id, bookingId));
	const counter = booking ? await counterSideOf(booking.counterBookingId, tx) : null;
	if (!booking || !canStartRecurring(booking, counter))
		throw new RecurringError('Aus dieser Buchung lässt sich kein Dauerposten machen.');
	// One side of a transfer: the item must run between the accounts of both sides, from the
	// paying to the receiving one; both bookings become its first payment.
	const paying = booking.amount < 0 ? booking : null;
	const sides = counter
		? {
				out: paying ? booking.id : counter.id,
				in: paying ? counter.id : booking.id,
				from: paying ? booking.accountId : counter.accountId,
				to: paying ? counter.accountId : booking.accountId
			}
		: null;
	if (sides) {
		if (
			item.kind !== 'transfer' ||
			item.accountId !== sides.from ||
			item.targetAccountId !== sides.to
		)
			throw new RecurringError(
				'Die Buchung ist eine Umbuchung: Der Dauerposten muss eine Umbuchung zwischen denselben Konten sein.'
			);
	} else {
		if (booking.accountId !== item.accountId)
			throw new RecurringError('Aus dieser Buchung lässt sich kein Dauerposten machen.');
		if (booking.amount < 0 !== (item.kind === 'expense') || item.kind === 'transfer')
			throw new RecurringError('Die Art passt nicht zur Buchung (Ausgabe oder Einnahme).');
	}
	await tx
		.update(bookings)
		.set({ recurringId: item.id })
		.where(inArray(bookings.id, sides ? [sides.out, sides.in] : [bookingId]));
	const first = isFirstPayment(booking.bookingDate, item.startDate);
	if (first)
		await tx.insert(dueItems).values({
			recurringId: item.id,
			dueDate: item.startDate,
			bookingDate: booking.bookingDate,
			amount: Math.abs(booking.amount),
			status: 'booked',
			bookingId: sides ? sides.out : bookingId,
			targetBookingId: sides ? sides.in : null
		});
	await audit(tx, {
		actor,
		entityType: 'booking',
		action: 'update',
		entityId: bookingId,
		entityLabel: booking.counterparty ?? booking.purpose ?? 'Buchung',
		after: { recurringItem: item.name, firstPayment: first }
	});
}

/** "Gekündigt am": sets the cancellation day of a contract (the end follows as usual). */
export async function markCancelled(actor: NonNullable<Actor> & Viewer, id: string, day: string) {
	const current = await requireEditable(actor, id);
	if (!current.contract) throw new RecurringError('Dieser Dauerposten hat keine Vertragsdaten.');
	await updateRecurring(actor, id, valuesOf(current), { ...current.contract, cancelledOn: day });
}

export async function updateRecurring(
	actor: NonNullable<Actor> & Viewer,
	id: string,
	input: RecurringValues,
	contract: Contract | null = null
) {
	const current = await requireEditable(actor, id);
	const values = {
		...input,
		endDate: endDateAfterSave(input.endDate, contract, current.contract)
	};
	// Expense or income becomes a transfer, or the other way round.
	const converting =
		values.kind !== current.kind && (values.kind === 'transfer' || current.kind === 'transfer');
	if (converting) await requireConvertible(id);
	// Unchanged accounts stay allowed (the creator of a transfer keeps it); any other choice
	// needs the right a new item would need – also a transfer becoming an expense on its source.
	const sameAccounts =
		!converting &&
		values.accountId === current.accountId &&
		(values.kind !== 'transfer' || values.targetAccountId === current.targetAccountId);
	if (!sameAccounts) await requireEditableAccount(actor, values);
	else if (values.kind !== 'transfer' && current.account.type === 'sparbuch')
		throw new RecurringError('Auf diesem Konto darfst du keine Dauerposten anlegen.');
	await requireTarget(db, values, current.targetAccountId ?? undefined);
	await db.transaction(async (tx) => {
		await tx
			.update(recurringItems)
			.set({ ...values, updatedAt: new Date() })
			.where(eq(recurringItems.id, id));
		await saveContract(tx, id, contract);
		if (converting) await convertDues(tx, id, values);
		const changes = diff(
			await auditFields(tx, valuesOf(current), current.contract),
			await auditFields(tx, values, contract)
		);
		if (changes) {
			await audit(tx, {
				actor,
				entityType: 'recurring',
				action: 'update',
				entityId: id,
				entityLabel: values.name,
				...changes
			});
		}
	});
	await syncDues([id]);
}

/** A loan or a linked savings goal only fits an expense: those items stay what they are. */
async function requireConvertible(id: string) {
	const [loan] = await db
		.select({ id: loans.recurringId })
		.from(loans)
		.where(eq(loans.recurringId, id))
		.limit(1);
	if (loan)
		throw new RecurringError(
			'Zu diesem Dauerposten gehört ein Darlehen. Entferne es zuerst, dann lässt er sich umwandeln.'
		);
	const [goal] = await db
		.select({ name: savingsGoals.name })
		.from(savingsGoals)
		.where(eq(savingsGoals.recurringId, id))
		.limit(1);
	if (goal)
		throw new RecurringError(
			`Das Sparziel „${goal.name}“ ist mit diesem Dauerposten verknüpft. Löse die Verknüpfung zuerst, dann lässt er sich umwandeln.`
		);
}

/**
 * After a conversion the due items get their bookings on the new accounts: provisional ones move
 * or are created (the sync then sets amount, sign and fields), real ones stay where the bank put
 * them and are released from the item if it no longer touches their account.
 */
async function convertDues(tx: Tx, id: string, values: RecurringValues) {
	const target = values.kind === 'transfer' ? values.targetAccountId : null;
	const rows = await tx.select().from(dueItems).where(eq(dueItems.recurringId, id));
	const ids = rows.flatMap((r) => [r.bookingId, r.targetBookingId]).filter((b) => b !== null);
	const linked = ids.length
		? await tx
				.select({
					id: bookings.id,
					accountId: bookings.accountId,
					source: bookings.source,
					amount: bookings.amount
				})
				.from(bookings)
				.where(inArray(bookings.id, ids))
		: [];
	for (const row of rows) {
		const plan = planConversion(row, linked, values.accountId, target, values.kind === 'income');
		if (plan.remove.length) await tx.delete(bookings).where(inArray(bookings.id, plan.remove));
		if (plan.release.length)
			await tx
				.update(bookings)
				.set({ recurringId: null, updatedAt: new Date() })
				.where(inArray(bookings.id, plan.release));
		const provisional = async (accountId: string, amount: number) => {
			const [b] = await tx
				.insert(bookings)
				.values({
					accountId,
					amount,
					bookingDate: row.bookingDate,
					purpose: values.name,
					counterparty: values.kind === 'transfer' ? null : values.counterparty,
					categoryId: values.categoryId,
					source: 'provisional',
					recurringId: id
				})
				.returning({ id: bookings.id });
			return b.id;
		};
		const bookingId = plan.createSource
			? await provisional(values.accountId, values.kind === 'income' ? row.amount : -row.amount)
			: plan.bookingId;
		const targetBookingId =
			plan.createTarget && target ? await provisional(target, row.amount) : plan.targetBookingId;
		// A paid due date whose payment was released (it ran the wrong way): the sync plans it
		// again as provisional.
		if (row.status !== 'skipped' && bookingId === null && targetBookingId === null)
			await tx.delete(dueItems).where(eq(dueItems.id, row.id));
		else if (bookingId !== row.bookingId || targetBookingId !== row.targetBookingId)
			await tx
				.update(dueItems)
				.set({ bookingId, targetBookingId, updatedAt: new Date() })
				.where(eq(dueItems.id, row.id));
	}
}

export async function setRecurringArchived(
	actor: NonNullable<Actor> & Viewer,
	id: string,
	archived: boolean
) {
	const item = await getRecurringFor(actor, id);
	if (!item) throw new RecurringError('Dauerposten nicht gefunden.');
	if (!item.canManage) throw new RecurringError('Du darfst diesen Dauerposten nicht bearbeiten.');
	await db.transaction(async (tx) => {
		await tx
			.update(recurringItems)
			.set({ archivedAt: archived ? new Date() : null, updatedAt: new Date() })
			.where(eq(recurringItems.id, id));
		await audit(tx, {
			actor,
			entityType: 'recurring',
			action: archived ? 'archive' : 'restore',
			entityId: id,
			entityLabel: item.name
		});
	});
	await syncDues([id]);
}

export async function deleteRecurring(actor: NonNullable<Actor> & Viewer, id: string) {
	const item = await getRecurringFor(actor, id);
	if (!item) throw new RecurringError('Dauerposten nicht gefunden.');
	if (!item.canManage) throw new RecurringError('Du darfst diesen Dauerposten nicht bearbeiten.');
	if (await recurringHasData(id))
		throw new RecurringError('Der Dauerposten hat Buchungen und kann nur archiviert werden.');
	const snapshot = await db.transaction(async (tx) => {
		const before = await auditFields(tx, valuesOf(item), item.contract);
		const snap = await snapshotRecurring(tx, id);
		await toTrash(tx, actor, {
			type: 'recurring',
			id,
			label: item.name,
			accountId: item.accountId,
			snapshot: snap
		});
		await deleteDuesOf(tx, id);
		await tx.delete(recurringItems).where(eq(recurringItems.id, id));
		await audit(tx, {
			actor,
			entityType: 'recurring',
			action: 'delete',
			entityId: id,
			entityLabel: item.name,
			before: { ...before, amount: item.amount }
		});
		return snap;
	});
	await trashFiles(snapshot);
}

const DATE_TAKEN = 'Für dieses Datum gibt es schon einen Betrag.';

/** Adds an amount valid from a date (past or future). */
/** Pauses the item (replaces an existing pause). */
export async function setPause(
	actor: NonNullable<Actor> & Viewer,
	id: string,
	pause: { pauseFrom: string; pauseUntil: string | null }
) {
	const item = await requireEditable(actor, id);
	await db.transaction(async (tx) => {
		await tx
			.update(recurringItems)
			.set({ ...pause, updatedAt: new Date() })
			.where(eq(recurringItems.id, id));
		await audit(tx, {
			actor,
			entityType: 'recurring',
			action: 'pause',
			entityId: id,
			entityLabel: item.name,
			before: item.pauseFrom ? { pauseFrom: item.pauseFrom, pauseUntil: item.pauseUntil } : null,
			after: pause
		});
	});
	await syncDues([id]);
}

/**
 * Ends the pause: a pause that already began ends yesterday (so past due dates stay skipped),
 * one that has not begun yet is removed.
 */
export async function endPause(actor: NonNullable<Actor> & Viewer, id: string) {
	const item = await requireEditable(actor, id);
	if (!item.pauseFrom) throw new RecurringError('Der Dauerposten ist nicht pausiert.');
	const today = todayBerlin();
	const next =
		item.pauseFrom < today
			? { pauseFrom: item.pauseFrom, pauseUntil: addDays(today, -1) }
			: { pauseFrom: null, pauseUntil: null };
	await db.transaction(async (tx) => {
		await tx
			.update(recurringItems)
			.set({ ...next, updatedAt: new Date() })
			.where(eq(recurringItems.id, id));
		await audit(tx, {
			actor,
			entityType: 'recurring',
			action: 'resume',
			entityId: id,
			entityLabel: item.name,
			before: { pauseFrom: item.pauseFrom, pauseUntil: item.pauseUntil },
			after: next.pauseFrom ? next : null
		});
	});
	await syncDues([id]);
}

export async function addAmount(
	actor: NonNullable<Actor> & Viewer,
	id: string,
	entry: { amount: number; validFrom: string }
) {
	const item = await requireEditable(actor, id);
	try {
		await db.transaction(async (tx) => {
			await tx.insert(recurringAmounts).values({ recurringId: id, ...entry });
			await audit(tx, {
				actor,
				entityType: 'recurring',
				action: 'amount_change',
				entityId: id,
				entityLabel: item.name,
				before: null,
				after: entry
			});
		});
	} catch (e) {
		if (isUniqueViolation(e)) throw new RecurringError(DATE_TAKEN);
		throw e;
	}
	await syncDues([id]);
}

export async function updateAmount(
	actor: NonNullable<Actor> & Viewer,
	id: string,
	amountId: string,
	entry: { amount: number; validFrom: string }
) {
	const item = await requireEditable(actor, id);
	const current = item.amounts.find((a) => a.id === amountId);
	if (!current) throw new RecurringError('Betrag nicht gefunden.');
	try {
		await db.transaction(async (tx) => {
			await tx.update(recurringAmounts).set(entry).where(eq(recurringAmounts.id, amountId));
			const changes = diff({ amount: current.amount, validFrom: current.validFrom }, entry);
			if (changes) {
				await audit(tx, {
					actor,
					entityType: 'recurring',
					action: 'amount_change',
					entityId: id,
					entityLabel: item.name,
					...changes
				});
			}
		});
	} catch (e) {
		if (isUniqueViolation(e)) throw new RecurringError(DATE_TAKEN);
		throw e;
	}
	await syncDues([id]);
}

export async function deleteAmount(
	actor: NonNullable<Actor> & Viewer,
	id: string,
	amountId: string
) {
	const item = await requireEditable(actor, id);
	const current = item.amounts.find((a) => a.id === amountId);
	if (!current) throw new RecurringError('Betrag nicht gefunden.');
	await db.transaction(async (tx) => {
		const others = await tx
			.select({ id: recurringAmounts.id })
			.from(recurringAmounts)
			.where(and(eq(recurringAmounts.recurringId, id), ne(recurringAmounts.id, amountId)));
		if (!others.length) throw new RecurringError('Der letzte Betrag kann nicht gelöscht werden.');
		await tx.delete(recurringAmounts).where(eq(recurringAmounts.id, amountId));
		await audit(tx, {
			actor,
			entityType: 'recurring',
			action: 'amount_change',
			entityId: id,
			entityLabel: item.name,
			before: { amount: current.amount, validFrom: current.validFrom },
			after: null
		});
	});
	await syncDues([id]);
}
