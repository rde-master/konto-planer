// Page "Ohne Kategorie": real bookings without category on accounts the user edits, with a
// suggestion each (`suggestCategory()`), figures and assigning one, similar or many at once.
import { and, desc, eq, gte, inArray, isNull, lt, sql, type SQL } from 'drizzle-orm';
import { db } from './db/index.js';
import { accounts, bookings, counterpartyCategories, recurringItems } from './db/schema.js';
import { audit, type Actor } from './audit.js';
import { canEditAccount, type Viewer } from './account-rules.js';
import { listAccountsFor } from './accounts.js';
import { BookingError, rememberCategory } from './bookings.js';
import { categoryInfo, listCategories } from './categories.js';
import { activeRules } from './rules.js';
import { adoptCategories } from './recurring-category.js';
import { logoOf, logoOverrides } from './logos.js';
import { payeeKey } from '../import-match.js';
import { bookingTitle } from '../booking-list.js';
import { todayBerlin } from '../dates.js';
import { addDays } from '../recurring.js';
import type { LogoRef } from '../logos.js';
import {
	historyIndex,
	similarIds,
	suggestCategory,
	uncategorizedStats,
	type Suggestion,
	type UncategorizedStats
} from '../uncategorized.js';

/** Days of the share "eingeordnet" in the dashboard. */
export const SHARE_DAYS = 90;

async function editableIds(viewer: Viewer): Promise<string[]> {
	return (await listAccountsFor(viewer))
		.filter((a) => canEditAccount(a.level, a.archivedAt !== null))
		.map((a) => a.id);
}

/** Real money that is not moved between own accounts (as in the reports). */
function external(): SQL[] {
	return [
		inArray(bookings.source, ['manual', 'import']),
		isNull(bookings.counterBookingId),
		sql`not exists (select 1 from recurring_items ri where ri.id = ${bookings.recurringId} and ri.kind = 'transfer')`
	];
}

/**
 * Bookings that still need a category: manual or imported, not split, not a transfer between
 * own accounts, on the given accounts.
 */
function openConditions(accountIds: string[]): SQL {
	return and(
		inArray(bookings.accountId, accountIds),
		isNull(bookings.categoryId),
		...external(),
		sql`not exists (select 1 from booking_parts bp where bp.booking_id = ${bookings.id})`
	)!;
}

/** Number of bookings without category the user could assign (link on the booking list). */
export async function uncategorizedCount(viewer: Viewer): Promise<number> {
	const ids = await editableIds(viewer);
	if (!ids.length) return 0;
	const [row] = await db
		.select({ n: sql<number>`count(*)::int` })
		.from(bookings)
		.where(openConditions(ids));
	return row?.n ?? 0;
}

export type UncategorizedItem = {
	id: string;
	accountId: string;
	accountName: string;
	accountColor: string;
	bookingDate: string;
	amount: number;
	title: string;
	counterparty: string | null;
	purpose: string | null;
	bookingText: string | null;
	bankCategory: string | null;
	/** `payeeKey()` with the merchant of a payment service – what "similar" means. */
	key: string | null;
	logo: LogoRef | null;
	/** Name for the initials of the logo. */
	logoName: string | null;
	recurringName: string | null;
	suggestion: Suggestion | null;
};

/** The bookings without category with their suggestions, newest first. */
async function loadItems(viewer: Viewer, altNames: boolean): Promise<UncategorizedItem[]> {
	const visible = await listAccountsFor(viewer);
	const ids = visible
		.filter((a) => canEditAccount(a.level, a.archivedAt !== null))
		.map((a) => a.id);
	if (!ids.length) return [];
	const [rows, rules, remembered, history, cats] = await Promise.all([
		db
			.select({
				id: bookings.id,
				accountId: bookings.accountId,
				accountName: accounts.name,
				accountColor: accounts.color,
				bookingDate: bookings.bookingDate,
				amount: bookings.amount,
				counterparty: bookings.counterparty,
				purpose: bookings.purpose,
				iban: bookings.iban,
				bookingText: bookings.bookingText,
				bankCategory: bookings.bankCategory,
				recurringId: bookings.recurringId,
				recurringName: recurringItems.name,
				altName: recurringItems.altName
			})
			.from(bookings)
			.innerJoin(accounts, eq(accounts.id, bookings.accountId))
			.leftJoin(recurringItems, eq(recurringItems.id, bookings.recurringId))
			.where(openConditions(ids))
			.orderBy(desc(bookings.bookingDate), desc(bookings.createdAt)),
		activeRules(),
		db.select().from(counterpartyCategories),
		// What the user decided before for a payee – on every account they see.
		db
			.select({
				iban: bookings.iban,
				counterparty: bookings.counterparty,
				purpose: bookings.purpose,
				categoryId: bookings.categoryId
			})
			.from(bookings)
			.where(
				and(
					inArray(
						bookings.accountId,
						visible.map((a) => a.id)
					),
					inArray(bookings.source, ['manual', 'import']),
					sql`${bookings.categoryId} is not null`
				)
			)
			.orderBy(desc(bookings.bookingDate), desc(bookings.createdAt)),
		listCategories()
	]);
	const ctx = {
		rules,
		remembered: new Map(remembered.map((r) => [r.key, r.categoryId])),
		history: historyIndex(
			history.map((h) => ({
				key: payeeKey({
					counterpartyIban: h.iban,
					counterparty: h.counterparty,
					purpose: h.purpose
				}),
				categoryId: h.categoryId!
			}))
		),
		byName: new Map(cats.map((c) => [c.name.toLowerCase(), c.id])),
		categoryIds: new Set(cats.map((c) => c.id))
	};
	const logoKey = (r: (typeof rows)[number]) =>
		payeeKey({ counterpartyIban: r.iban, counterparty: r.counterparty });
	const overrides = await logoOverrides(rows.map(logoKey));
	return rows.map((r) => {
		const key = payeeKey({
			counterpartyIban: r.iban,
			counterparty: r.counterparty,
			purpose: r.purpose
		});
		const logoName = r.counterparty ?? (r.recurringId ? r.purpose : null);
		return {
			id: r.id,
			accountId: r.accountId,
			accountName: r.accountName,
			accountColor: r.accountColor,
			bookingDate: r.bookingDate,
			amount: r.amount,
			title: bookingTitle(r, altNames),
			counterparty: r.counterparty,
			purpose: r.purpose,
			bookingText: r.bookingText,
			bankCategory: r.bankCategory,
			key,
			logo: logoOf(overrides, logoKey(r), logoName),
			logoName,
			recurringName: r.recurringName,
			suggestion: suggestCategory({ ...r, key }, ctx)
		};
	});
}

/**
 * Expenses of the last `SHARE_DAYS` days on the given accounts: all and those without category
 * (negative cents) – the dashboard shows the share that has one.
 */
async function recentExpenses(accountIds: string[]) {
	const since = addDays(todayBerlin(), -SHARE_DAYS);
	const [row] = await db
		.select({
			total: sql<string | null>`sum(${bookings.amount})`,
			open: sql<
				string | null
			>`sum(${bookings.amount}) filter (where ${bookings.categoryId} is null and not exists (select 1 from booking_parts bp where bp.booking_id = ${bookings.id}))`
		})
		.from(bookings)
		.where(
			and(
				inArray(bookings.accountId, accountIds),
				lt(bookings.amount, 0),
				gte(bookings.bookingDate, since),
				...external()
			)
		);
	return { total: Number(row?.total ?? 0), open: Number(row?.open ?? 0) };
}

export type UncategorizedView = {
	items: UncategorizedItem[];
	stats: UncategorizedStats;
	/** Expenses of the last `SHARE_DAYS` days: all and without category (negative cents). */
	recent: { total: number; open: number };
};

export async function uncategorizedFor(
	viewer: Viewer,
	altNames: boolean
): Promise<UncategorizedView> {
	const items = await loadItems(viewer, altNames);
	const ids = await editableIds(viewer);
	return {
		items,
		stats: uncategorizedStats(items),
		recent: ids.length ? await recentExpenses(ids) : { total: 0, open: 0 }
	};
}

/**
 * Gives the bookings the category – only those still without one on accounts the actor edits.
 * The payee keeps the choice for later imports, as with the category select of a booking.
 * Returns the number of bookings changed.
 */
export async function categorizeBookings(
	actor: NonNullable<Actor> & Viewer,
	ids: string[],
	categoryId: string
): Promise<number> {
	const accountIds = await editableIds(actor);
	if (!ids.length || !accountIds.length) return 0;
	const category = await categoryInfo(db);
	const cat = category(categoryId);
	if (!cat) throw new BookingError('Diese Kategorie gibt es nicht.');
	const name = cat.parentName ? `${cat.parentName} › ${cat.name}` : cat.name;
	const open = await db
		.select({
			id: bookings.id,
			iban: bookings.iban,
			counterparty: bookings.counterparty,
			purpose: bookings.purpose,
			recurringId: bookings.recurringId
		})
		.from(bookings)
		.where(and(inArray(bookings.id, ids), openConditions(accountIds)));
	if (!open.length) return 0;
	await db.transaction(async (tx) => {
		await tx
			.update(bookings)
			.set({ categoryId, updatedAt: new Date() })
			.where(
				and(
					inArray(
						bookings.id,
						open.map((b) => b.id)
					),
					isNull(bookings.categoryId)
				)
			);
		const remembered = new Set<string>();
		for (const b of open) {
			const key = payeeKey({
				counterpartyIban: b.iban,
				counterparty: b.counterparty,
				purpose: b.purpose
			});
			if (key && !remembered.has(key)) {
				remembered.add(key);
				await rememberCategory(tx, b, categoryId);
			}
			await audit(tx, {
				actor,
				entityType: 'booking',
				action: 'update',
				entityId: b.id,
				entityLabel: b.counterparty ?? b.purpose ?? 'Buchung',
				before: { category: null },
				after: { category: name }
			});
		}
	});
	// Payments of recurring items without a category: the items take it over.
	if (open.some((b) => b.recurringId)) await adoptCategories();
	return open.length;
}

/**
 * Takes over the suggestions: of one category, or all (`categoryId` null). Suggestions are
 * computed anew, so the result is what the page showed unless something changed meanwhile.
 */
export async function acceptSuggestions(
	actor: NonNullable<Actor> & Viewer,
	categoryId: string | null
): Promise<number> {
	const items = await loadItems(actor, false);
	const groups = new Map<string, string[]>();
	for (const i of items) {
		const s = i.suggestion?.categoryId;
		if (!s || (categoryId && s !== categoryId)) continue;
		groups.set(s, [...(groups.get(s) ?? []), i.id]);
	}
	let count = 0;
	for (const [cat, ids] of groups) count += await categorizeBookings(actor, ids, cat);
	return count;
}

/** Ids of the booking and – if wanted – of the other bookings of its payee without category. */
export async function withSimilar(viewer: Viewer, id: string): Promise<string[]> {
	return [id, ...similarIds(await loadItems(viewer, false), id)];
}
