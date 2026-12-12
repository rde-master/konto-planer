import { asc, count, eq, inArray, isNotNull, or, sql } from 'drizzle-orm';
import type { PgColumn, PgTable } from 'drizzle-orm/pg-core';
import { db } from './db/index.js';
import {
	bookingParts,
	bookings,
	bookingTemplates,
	budgets,
	categories,
	categoryRules,
	counterpartyCategories,
	recurringItems,
	type Category
} from './db/schema.js';
import { audit, auditMany, type Actor, type AuditEntry } from './audit.js';
import { snapshotCategory, toTrash } from './trash.js';
import { diff } from './audit-rules.js';
import { DEFAULT_CATEGORIES, type CategoryValues, type MoveTarget } from './category-rules.js';
import { budgetPlan, EMPTY_USAGE, type CategoryUsage } from '../category-move.js';
import type { CategoryCounts } from '../category-counts.js';
import type { Viewer } from './account-rules.js';
import { listAccountsFor } from './accounts.js';

export class CategoryError extends Error {}

function isUniqueViolation(e: unknown): boolean {
	const err = e as { code?: string; cause?: { code?: string } };
	return err?.code === '23505' || err?.cause?.code === '23505';
}

const NAME_TAKEN = 'Diesen Namen gibt es hier schon.';

type Executor = Pick<typeof db, 'select'>;

/** Audit fields; the parent is logged by name so the entry stays readable. */
async function auditFields(executor: Executor, c: Pick<Category, 'name' | 'parentId' | 'color'>) {
	let parent: string | null = null;
	if (c.parentId) {
		const [row] = await executor
			.select({ name: categories.name })
			.from(categories)
			.where(eq(categories.id, c.parentId));
		parent = row?.name ?? null;
	}
	return { name: c.name, parent, color: c.color };
}

/** Looks up category name, inherited color and parent name by id. */
export async function categoryInfo(executor: Executor) {
	const rows = await executor.select().from(categories);
	const byId = new Map(rows.map((c) => [c.id, c]));
	return (id: string | null) => {
		const c = id ? byId.get(id) : undefined;
		if (!c) return null;
		const parent = c.parentId ? byId.get(c.parentId) : undefined;
		return {
			name: c.name,
			color: parent ? parent.color : c.color,
			parentName: parent?.name ?? null
		};
	};
}

export function listCategories(): Promise<Category[]> {
	return db.select().from(categories).orderBy(asc(categories.name));
}

export async function createCategory(
	actor: NonNullable<Actor>,
	values: CategoryValues
): Promise<string> {
	try {
		return await db.transaction(async (tx) => {
			const [created] = await tx.insert(categories).values(values).returning();
			await audit(tx, {
				actor,
				entityType: 'category',
				action: 'create',
				entityId: created.id,
				entityLabel: created.name,
				after: await auditFields(tx, created)
			});
			return created.id;
		});
	} catch (e) {
		if (isUniqueViolation(e)) throw new CategoryError(NAME_TAKEN);
		throw e;
	}
}

export async function updateCategory(
	actor: NonNullable<Actor>,
	id: string,
	values: CategoryValues
) {
	try {
		await db.transaction(async (tx) => {
			const [current] = await tx.select().from(categories).where(eq(categories.id, id));
			if (!current) throw new CategoryError('Kategorie nicht gefunden.');
			await tx
				.update(categories)
				.set({ ...values, updatedAt: new Date() })
				.where(eq(categories.id, id));
			const changes = diff(await auditFields(tx, current), await auditFields(tx, values));
			if (changes) {
				await audit(tx, {
					actor,
					entityType: 'category',
					action: 'update',
					entityId: id,
					entityLabel: values.name,
					...changes
				});
			}
		});
	} catch (e) {
		if (isUniqueViolation(e)) throw new CategoryError(NAME_TAKEN);
		throw e;
	}
}

/**
 * Deletes a category and (for main categories) its subcategories; every deleted
 * category gets its own log entry. Bookings keep existing and become uncategorised
 * (their foreign key uses ON DELETE SET NULL).
 */
export async function deleteCategory(actor: NonNullable<Actor>, id: string): Promise<string> {
	return db.transaction((tx) => deleteIn(tx, actor, id));
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

async function deleteIn(tx: Tx, actor: NonNullable<Actor>, id: string): Promise<string> {
	const affected = await tx
		.select()
		.from(categories)
		.where(or(eq(categories.id, id), eq(categories.parentId, id)));
	const target = affected.find((c) => c.id === id);
	if (!target) throw new CategoryError('Kategorie nicht gefunden.');
	const parentName = target.parentId ? (await auditFields(tx, target)).parent : null;
	// Children first, so their log entries still name the parent.
	for (const c of [...affected.filter((c) => c.id !== id), target]) {
		await audit(tx, {
			actor,
			entityType: 'category',
			action: 'delete',
			entityId: c.id,
			entityLabel: c.name,
			before: { name: c.name, parent: c.id === id ? parentName : target.name, color: c.color }
		});
	}
	await toTrash(tx, actor, {
		type: 'category',
		id,
		label: target.name,
		snapshot: await snapshotCategory(tx, id)
	});
	await tx.delete(categories).where(eq(categories.id, id));
	return target.name;
}

/** How many bookings, parts, items, rules … point to each category (for "Buchungen umziehen"). */
export async function categoryUsage(): Promise<Record<string, CategoryUsage>> {
	const usage: Record<string, CategoryUsage> = {};
	const tally = async (key: keyof CategoryUsage, table: PgTable, column: PgColumn) => {
		const rows = await db
			.select({ id: column, n: count() })
			.from(table)
			.where(isNotNull(column))
			.groupBy(column);
		for (const r of rows) {
			const id = r.id as string;
			usage[id] ??= { ...EMPTY_USAGE };
			usage[id][key] = r.n;
		}
	};
	await tally('bookings', bookings, bookings.categoryId);
	await tally('parts', bookingParts, bookingParts.categoryId);
	await tally('items', recurringItems, recurringItems.categoryId);
	await tally('rules', categoryRules, categoryRules.categoryId);
	await tally('payees', counterpartyCategories, counterpartyCategories.categoryId);
	await tally('templates', bookingTemplates, bookingTemplates.categoryId);
	await tally('budgets', budgets, budgets.categoryId);
	return usage;
}

/**
 * Bookings per category for the categories page: a booking counts for its category and for the
 * categories of its split parts, once each; `total` counts the bookings of a main category and its
 * subcategories once. Admins count all bookings, others only those on accounts they may see.
 */
export async function bookingCounts(viewer: Viewer): Promise<CategoryCounts> {
	let scope = sql`true`;
	if (viewer.role !== 'admin') {
		const ids = (await listAccountsFor(viewer)).map((a) => a.id);
		if (!ids.length) return { own: {}, total: {} };
		scope = sql`b.account_id in (${sql.join(
			ids.map((id) => sql`${id}`),
			sql`, `
		)})`;
	}
	// `union` (not `union all`) drops a part in the booking's own category.
	const touched = sql`
		select b.id as booking_id, b.category_id as category_id
		from bookings b where b.category_id is not null and ${scope}
		union
		select bp.booking_id, bp.category_id
		from booking_parts bp join bookings b on b.id = bp.booking_id
		where bp.category_id is not null and ${scope}`;
	const [own, total] = await Promise.all([
		db.execute<{ id: string; n: number }>(
			sql`select t.category_id as id, count(*)::int as n from (${touched}) t group by t.category_id`
		),
		db.execute<{ id: string; n: number }>(
			sql`select coalesce(c.parent_id, c.id) as id, count(distinct t.booking_id)::int as n
				from (${touched}) t join categories c on c.id = t.category_id
				group by coalesce(c.parent_id, c.id)`
		)
	]);
	return {
		own: Object.fromEntries(own.map((r) => [r.id, Number(r.n)])),
		total: Object.fromEntries(total.map((r) => [r.id, Number(r.n)]))
	};
}

export type MoveResult = {
	source: string;
	target: string;
	usage: CategoryUsage;
	keptBudgets: number;
	deleted: boolean;
};

/**
 * "Buchungen umziehen": everything that points to the source category – bookings, booking parts,
 * recurring items (with their provisional bookings), rules, remembered payees, templates and
 * budgets – points to the target afterwards. Subcategories keep theirs. A budget stays with the
 * source if the target already has one for the same account or owner. The target may be created
 * on the way; the source may be deleted on the way (into the trash, it is empty by then).
 */
export async function moveCategory(
	actor: NonNullable<Actor>,
	move: { sourceId: string; target: MoveTarget; deleteSource: boolean }
): Promise<MoveResult> {
	try {
		return await db.transaction(async (tx) => {
			const [source] = await tx.select().from(categories).where(eq(categories.id, move.sourceId));
			if (!source) throw new CategoryError('Kategorie nicht gefunden.');
			if (move.deleteSource) {
				const [child] = await tx
					.select({ id: categories.id })
					.from(categories)
					.where(eq(categories.parentId, source.id))
					.limit(1);
				if (child)
					throw new CategoryError(
						'Eine Kategorie mit Unterkategorien lässt sich hier nicht löschen.'
					);
			}
			let target: Category | undefined;
			if ('id' in move.target) {
				[target] = await tx.select().from(categories).where(eq(categories.id, move.target.id));
				if (!target || target.id === source.id)
					throw new CategoryError('Bitte eine andere Kategorie wählen.');
			} else {
				[target] = await tx.insert(categories).values(move.target.values).returning();
				await audit(tx, {
					actor,
					entityType: 'category',
					action: 'create',
					entityId: target.id,
					entityLabel: target.name,
					after: await auditFields(tx, target)
				});
			}
			const from = source.id;
			const to = target.id;
			const now = new Date();
			const change = { before: { category: source.name }, after: { category: target.name } };
			const entries: AuditEntry[] = [];

			const movedBookings = await tx
				.update(bookings)
				.set({ categoryId: to, updatedAt: now })
				.where(eq(bookings.categoryId, from))
				.returning({
					id: bookings.id,
					counterparty: bookings.counterparty,
					purpose: bookings.purpose
				});
			for (const b of movedBookings)
				entries.push({
					actor,
					entityType: 'booking',
					action: 'update',
					entityId: b.id,
					entityLabel: b.counterparty ?? b.purpose ?? 'Buchung',
					...change
				});

			const movedParts = await tx
				.update(bookingParts)
				.set({ categoryId: to })
				.where(eq(bookingParts.categoryId, from))
				.returning({ id: bookingParts.id });

			const movedItems = await tx
				.update(recurringItems)
				.set({ categoryId: to, updatedAt: now })
				.where(eq(recurringItems.categoryId, from))
				.returning({ id: recurringItems.id, name: recurringItems.name });
			for (const r of movedItems)
				entries.push({
					actor,
					entityType: 'recurring',
					action: 'update',
					entityId: r.id,
					entityLabel: r.name,
					...change
				});

			const movedRules = await tx
				.update(categoryRules)
				.set({ categoryId: to, updatedAt: now })
				.where(eq(categoryRules.categoryId, from))
				.returning({ id: categoryRules.id, value: categoryRules.value });
			for (const r of movedRules)
				entries.push({
					actor,
					entityType: 'rule',
					action: 'update',
					entityId: r.id,
					entityLabel: r.value,
					...change
				});

			const movedPayees = await tx
				.update(counterpartyCategories)
				.set({ categoryId: to, updatedAt: now })
				.where(eq(counterpartyCategories.categoryId, from))
				.returning({ key: counterpartyCategories.key });

			const movedTemplates = await tx
				.update(bookingTemplates)
				.set({ categoryId: to, updatedAt: now })
				.where(eq(bookingTemplates.categoryId, from))
				.returning({ id: bookingTemplates.id, name: bookingTemplates.name });
			for (const t of movedTemplates)
				entries.push({
					actor,
					entityType: 'template',
					action: 'update',
					entityId: t.id,
					entityLabel: t.name,
					...change
				});

			const scoped = { id: budgets.id, accountId: budgets.accountId, ownerId: budgets.ownerId };
			const plan = budgetPlan(
				await tx.select(scoped).from(budgets).where(eq(budgets.categoryId, from)),
				await tx.select(scoped).from(budgets).where(eq(budgets.categoryId, to))
			);
			if (plan.move.length) {
				await tx
					.update(budgets)
					.set({ categoryId: to, updatedAt: now })
					.where(inArray(budgets.id, plan.move));
				for (const id of plan.move)
					entries.push({
						actor,
						entityType: 'budget',
						action: 'update',
						entityId: id,
						entityLabel: target.name,
						...change
					});
			}

			const usage: CategoryUsage = {
				bookings: movedBookings.length,
				parts: movedParts.length,
				items: movedItems.length,
				rules: movedRules.length,
				payees: movedPayees.length,
				templates: movedTemplates.length,
				budgets: plan.move.length
			};
			entries.push({
				actor,
				entityType: 'category',
				action: 'move',
				entityId: from,
				entityLabel: source.name,
				after: {
					moveTarget: target.name,
					movedBookings: usage.bookings,
					movedParts: usage.parts,
					movedItems: usage.items,
					movedRules: usage.rules,
					movedPayees: usage.payees,
					movedTemplates: usage.templates,
					movedBudgets: usage.budgets,
					keptBudgets: plan.keep.length
				}
			});
			await auditMany(tx, entries);

			if (move.deleteSource) await deleteIn(tx, actor, from);
			return {
				source: source.name,
				target: target.name,
				usage,
				keptBudgets: plan.keep.length,
				deleted: move.deleteSource
			};
		});
	} catch (e) {
		if (isUniqueViolation(e)) throw new CategoryError(NAME_TAKEN);
		throw e;
	}
}

/** Creates the suggested categories; only while there are none yet. Returns the count. */
export async function createDefaultCategories(actor: NonNullable<Actor>): Promise<number> {
	return db.transaction(async (tx) => {
		const [any] = await tx.select({ id: categories.id }).from(categories).limit(1);
		if (any) throw new CategoryError('Es gibt schon Kategorien.');
		let count = 0;
		for (const main of DEFAULT_CATEGORIES) {
			const [created] = await tx
				.insert(categories)
				.values({ name: main.name, color: main.color })
				.returning();
			const subs = main.children.length
				? await tx
						.insert(categories)
						.values(main.children.map((name) => ({ name, parentId: created.id })))
						.returning()
				: [];
			for (const c of [created, ...subs]) {
				await audit(tx, {
					actor,
					entityType: 'category',
					action: 'create',
					entityId: c.id,
					entityLabel: c.name,
					after: { name: c.name, parent: c.parentId ? created.name : null, color: c.color }
				});
			}
			count += 1 + subs.length;
		}
		return count;
	});
}
