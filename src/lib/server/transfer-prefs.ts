// "Umbuchungen mitzählen": whether transfers between own accounts count as income and expense
// in the evaluations (start page, Auswertungen, budgets, recurring sums, monthly report).
// Every user switches this for themselves; off by default – a transfer is no expense.
import { eq } from 'drizzle-orm';
import { db } from './db/index.js';
import { users } from './db/schema.js';

export async function countTransfers(userId: string): Promise<boolean> {
	const [me] = await db
		.select({ on: users.countTransfers })
		.from(users)
		.where(eq(users.id, userId));
	return me?.on ?? false;
}

/** A display setting like the colour scheme: remembered, not logged. */
export async function setCountTransfers(userId: string, on: boolean) {
	await db.update(users).set({ countTransfers: on }).where(eq(users.id, userId));
}
