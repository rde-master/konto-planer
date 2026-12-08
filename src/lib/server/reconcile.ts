// Reconciliation with the bank: the periods the imports of an account cover, the bookings in
// them that were not in the export, and the comparison of the balance with the bank's.
import { and, desc, eq, inArray, isNotNull, isNull, lte, sql, type SQL } from 'drizzle-orm';
import { db } from './db/index.js';
import { bookings, imports } from './db/schema.js';
import { berlinDay } from '../dates.js';
import { coveredPeriod, explainDifference, type Difference, type Period } from '../reconcile.js';

/** Imports that count: taken over and not undone. */
const done = and(eq(imports.status, 'done'), isNull(imports.undoneAt));

/** Covered periods per account (see `coveredPeriod()`). */
export async function importPeriods(accountIds: string[]): Promise<Map<string, Period[]>> {
	const out = new Map<string, Period[]>();
	const ids = [...new Set(accountIds)];
	if (!ids.length) return out;
	const rows = await db
		.select({
			accountId: imports.accountId,
			from: imports.periodFrom,
			to: imports.periodTo,
			completedAt: imports.completedAt
		})
		.from(imports)
		.where(and(inArray(imports.accountId, ids), done, isNotNull(imports.periodFrom)));
	for (const r of rows) {
		if (!r.from || !r.to || !r.completedAt) continue;
		const period = coveredPeriod(r.from, r.to, berlinDay(new Date(r.completedAt)));
		if (period) out.set(r.accountId, [...(out.get(r.accountId) ?? []), period]);
	}
	return out;
}

/**
 * SQL for "zu prüfen": a booking that counts to the balance, lies in a covered period of its
 * account and is no row of an export. The same rule as `bankState()` gives `check` for.
 */
export function toCheckCondition(): SQL {
	return sql`(${bookings.checksum} is null
		and ${bookings.bookingDate} >= (select a.opening_date from accounts a where a.id = ${bookings.accountId})
		and exists (
			select 1 from imports i
			where i.account_id = ${bookings.accountId}
				and i.status = 'done' and i.undone_at is null
				and i.period_from is not null and i.period_to is not null
				and i.period_from <= ${bookings.bookingDate}
				and (${bookings.bookingDate} < i.period_to
					or (${bookings.bookingDate} = i.period_to
						and (i.completed_at at time zone 'Europe/Berlin')::date > i.period_to))
		))`;
}

export type ToCheck = { count: number; sum: number };

/** Number and sum of the bookings to check per account (accounts without any are left out). */
export async function toCheckCounts(accountIds: string[]): Promise<Map<string, ToCheck>> {
	const ids = [...new Set(accountIds)];
	if (!ids.length) return new Map();
	const rows = await db
		.select({
			accountId: bookings.accountId,
			count: sql<number>`count(*)::int`,
			sum: sql<string>`sum(${bookings.amount})`
		})
		.from(bookings)
		.where(and(inArray(bookings.accountId, ids), toCheckCondition()))
		.groupBy(bookings.accountId);
	return new Map(rows.map((r) => [r.accountId, { count: r.count, sum: Number(r.sum) }]));
}

export type Reconciliation = Difference & {
	/** Day of the bank's balance (the latest row of the latest export). */
	checkDate: string;
	bankBalance: number;
	/** The app's balance at the end of that day, as it is now. */
	appBalance: number;
	fileName: string;
	importedOn: string;
	/** Bookings to check: all of the account, and those up to the day of the check. */
	toCheck: ToCheck;
	toCheckUntil: ToCheck;
};

/**
 * The app's balance against the bank's on the day of the latest export, with what explains a
 * difference. Null while no export with a balance was imported.
 */
export async function reconciliationFor(account: {
	id: string;
	openingBalance: number;
	openingDate: string;
}): Promise<Reconciliation | null> {
	const [latest] = await db
		.select({
			checkDate: imports.checkDate,
			bankBalance: imports.bankBalance,
			fileName: imports.fileName,
			completedAt: imports.completedAt
		})
		.from(imports)
		.where(
			and(
				eq(imports.accountId, account.id),
				done,
				isNotNull(imports.checkDate),
				isNotNull(imports.bankBalance)
			)
		)
		.orderBy(desc(imports.checkDate), desc(imports.completedAt))
		.limit(1);
	if (!latest?.checkDate || latest.bankBalance === null || !latest.completedAt) return null;
	const counted = and(
		eq(bookings.accountId, account.id),
		sql`${bookings.bookingDate} >= ${account.openingDate}`
	);
	const sumOf = async (where: SQL | undefined) => {
		const [row] = await db
			.select({
				count: sql<number>`count(*)::int`,
				sum: sql<string | null>`sum(${bookings.amount})`
			})
			.from(bookings)
			.where(where);
		return { count: row?.count ?? 0, sum: Number(row?.sum ?? 0) };
	};
	const [balance, toCheck, toCheckUntil, openingDay] = await Promise.all([
		sumOf(and(counted, lte(bookings.bookingDate, latest.checkDate))),
		sumOf(and(eq(bookings.accountId, account.id), toCheckCondition())),
		sumOf(
			and(
				eq(bookings.accountId, account.id),
				toCheckCondition(),
				lte(bookings.bookingDate, latest.checkDate)
			)
		),
		// Rows of an export on the opening day: counted on top of the opening balance.
		latest.checkDate >= account.openingDate
			? sumOf(
					and(
						eq(bookings.accountId, account.id),
						eq(bookings.bookingDate, account.openingDate),
						isNotNull(bookings.checksum)
					)
				)
			: Promise.resolve({ count: 0, sum: 0 })
	]);
	const appBalance = account.openingBalance + balance.sum;
	return {
		checkDate: latest.checkDate,
		bankBalance: latest.bankBalance,
		appBalance,
		fileName: latest.fileName,
		importedOn: berlinDay(new Date(latest.completedAt)),
		toCheck,
		toCheckUntil,
		...explainDifference({
			bankBalance: latest.bankBalance,
			appBalance,
			unconfirmedSum: toCheckUntil.sum,
			openingDaySum: openingDay.sum
		})
	};
}

/** File and day of the import that confirmed a booking (null without one). */
export async function confirmedBy(
	importId: string | null
): Promise<{ fileName: string; importedOn: string } | null> {
	if (!importId) return null;
	const [row] = await db
		.select({ fileName: imports.fileName, completedAt: imports.completedAt })
		.from(imports)
		.where(eq(imports.id, importId));
	return row?.completedAt
		? { fileName: row.fileName, importedOn: berlinDay(new Date(row.completedAt)) }
		: null;
}
