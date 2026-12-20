import { and, eq, gte, inArray, lte, sql } from 'drizzle-orm';
import { db } from './db/index.js';
import { accounts, bookingParts, bookings, recurringItems } from './db/schema.js';
import type { DrillBooking } from '../report-drill.js';
import type { Viewer } from './account-rules.js';
import { listAccountsFor } from './accounts.js';
import { listRecurringFor } from './recurring.js';
import { listCategories } from './categories.js';
import {
	averageIncrease,
	fixedCostsByMonth,
	inOutByMonth,
	monthRange,
	monthsBack,
	priceChanges,
	itemSides,
	ratio,
	regularIncomeByMonth,
	savedByMonth,
	type FixedItem,
	type PriceChange
} from '../reports.js';

/**
 * Account choice (`konto`, repeated): the chosen accounts, or – nothing chosen – the giro
 * accounts and credit cards. `alle` (older links) chooses every account.
 */
export async function reportAccounts(viewer: Viewer, choices: string[]) {
	const all = await listAccountsFor(viewer);
	const known = new Set(all.map((a) => a.id));
	const chosen = choices.includes('alle')
		? all.map((a) => a.id)
		: [...new Set(choices.filter((c) => known.has(c)))];
	const ids = chosen.length ? chosen : all.filter((a) => a.type !== 'sparbuch').map((a) => a.id);
	return {
		chosen,
		ids,
		/** Chip of the default choice. */
		allLabel: all.some((a) => a.type === 'kreditkarte')
			? 'Girokonten und Kreditkarten'
			: 'Girokonten',
		options: all.map((a) => ({ value: a.id, label: a.name, color: a.color }))
	};
}

/**
 * Bookings of the accounts in a period, with split parts and two flags: `transfer` between own
 * accounts (goal transfers, linked counter bookings, transfer items – they count as expense and
 * income like any booking) and `settlement` of a credit card (never counts: the card's
 * purchases are the expenses; also when an import took the place of a computed side).
 * `transfers` false leaves the transfers out ("Umbuchungen mitzählen" off).
 */
export async function reportBookings(
	ids: string[],
	from: string,
	to: string,
	transfers = true
): Promise<DrillBooking[]> {
	if (!ids.length) return [];
	const rows = await db
		.select({
			b: bookings,
			kind: recurringItems.kind,
			altName: recurringItems.altName,
			accountName: accounts.name,
			settlement: sql<boolean>`(${bookings.source} = 'settlement' or exists (select 1 from card_settlements cs where cs.giro_booking_id = ${bookings.id} or cs.card_booking_id = ${bookings.id}))`
		})
		.from(bookings)
		.innerJoin(accounts, eq(accounts.id, bookings.accountId))
		.leftJoin(recurringItems, eq(recurringItems.id, bookings.recurringId))
		.where(
			and(
				inArray(bookings.accountId, ids),
				gte(bookings.bookingDate, from),
				lte(bookings.bookingDate, to)
			)
		);
	const parts = rows.length
		? await db
				.select()
				.from(bookingParts)
				.where(
					inArray(
						bookingParts.bookingId,
						rows.map((r) => r.b.id)
					)
				)
		: [];
	const all = rows.map(({ b, kind, altName, accountName, settlement }) => ({
		id: b.id,
		bookingDate: b.bookingDate,
		amount: b.amount,
		categoryId: b.categoryId,
		parts: parts
			.filter((p) => p.bookingId === b.id)
			.map((p) => ({ amount: p.amount, categoryId: p.categoryId })),
		transfer: b.source === 'goal' || b.counterBookingId !== null || kind === 'transfer',
		settlement: Boolean(settlement),
		label: b.counterparty ?? b.purpose ?? 'Buchung',
		counterparty: b.counterparty,
		purpose: b.purpose,
		altName,
		accountName
	}));
	return transfers ? all : all.filter((b) => !b.transfer);
}

/**
 * Active recurring items of the accounts as income and expenses: a transfer is an expense on
 * its source and income on its target (`itemSides()`); `transfers` false leaves them out.
 */
export async function reportItems(
	viewer: Viewer,
	ids: string[],
	transfers = true
): Promise<FixedItem[]> {
	const items = (await listRecurringFor(viewer))
		.filter((i) => !i.archivedAt && (transfers || i.kind !== 'transfer'))
		.map((i) => ({
			id: i.id,
			accountId: i.accountId,
			targetAccountId: i.targetAccountId,
			name: i.name,
			kind: i.kind,
			categoryId: i.categoryId,
			interval: i.interval,
			customEvery: i.customEvery,
			customUnit: i.customUnit,
			startDate: i.startDate,
			endDate: i.endDate,
			pauseFrom: i.pauseFrom,
			pauseUntil: i.pauseUntil,
			amounts: i.amounts
		}));
	return itemSides(items, new Set(ids));
}

export async function reportCategories() {
	return (await listCategories()).map((c) => ({
		id: c.id,
		name: c.name,
		color: c.color,
		parentId: c.parentId
	}));
}

export type Metrics = {
	/** Fixed costs ÷ regular income this month (null without regular income). */
	fixedRatio: number | null;
	fixedCosts: number;
	regularIncome: number;
	/** Net moved to savings accounts ÷ income, last 12 months. */
	savingsRate: number | null;
	saved: number;
	income: number;
	/** Per month: savings rate (null without income). */
	months: { month: string; rate: number | null; saved: number; income: number }[];
	averageIncrease: number | null;
	increases: PriceChange[];
};

/**
 * Household metrics over all accounts the viewer sees (giro: income and costs; savings: saved).
 * `transfers` ("Umbuchungen mitzählen") decides whether transfer items count as fixed costs and
 * regular income; the savings rate always measures what went to the savings accounts.
 */
export async function metricsFor(
	viewer: Viewer,
	today: string,
	transfers = true
): Promise<Metrics> {
	const all = (await listAccountsFor(viewer)).filter((a) => !a.archivedAt);
	const giro = all.filter((a) => a.type !== 'sparbuch').map((a) => a.id);
	const savings = all.filter((a) => a.type === 'sparbuch').map((a) => a.id);
	const thisMonth = today.slice(0, 7);
	const months = monthsBack(thisMonth, 12);
	const from = `${months[0]}-01`;
	const to = monthRange(thisMonth).to;
	const [items, giroRows, savingsRows] = await Promise.all([
		reportItems(viewer, giro, transfers),
		reportBookings(giro, from, to),
		reportBookings(savings, from, to)
	]);
	const fixedCosts = fixedCostsByMonth(items, [thisMonth])[0].amount;
	const regularIncome = regularIncomeByMonth(items, [thisMonth])[0];
	// The savings rate keeps its meaning: what went to the savings accounts ÷ what was earned,
	// so transfers into the giro accounts are no income here.
	const incomes = inOutByMonth(
		giroRows.filter((b) => !b.transfer),
		months
	).map((m) => m.income);
	const saved = savedByMonth(savingsRows, months);
	const income = incomes.reduce((s, v) => s + v, 0);
	const savedTotal = saved.reduce((s, v) => s + v, 0);
	const increases = priceChanges(
		items.filter((i) => i.kind === 'expense' && !i.transfer),
		today
	);
	return {
		fixedRatio: ratio(fixedCosts, regularIncome),
		fixedCosts,
		regularIncome,
		savingsRate: ratio(savedTotal, income),
		saved: savedTotal,
		income,
		months: months.map((month, i) => ({
			month,
			rate: ratio(saved[i], incomes[i]),
			saved: saved[i],
			income: incomes[i]
		})),
		averageIncrease: averageIncrease(increases),
		increases: increases.slice(0, 5)
	};
}
