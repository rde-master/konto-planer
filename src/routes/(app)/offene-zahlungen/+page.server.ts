import { listAccountsFor } from '#lib/server/accounts.js';
import { listRecurringFor } from '#lib/server/recurring.js';
import { upcomingPayments } from '#lib/server/credit-cards.js';
import { addDays } from '#lib/recurring.js';
import { todayBerlin } from '#lib/dates.js';
import type { PageServerLoad } from './$types';

const RANGES = [30, 90, 365] as const;

export const load: PageServerLoad = async ({ locals, url }) => {
	const user = locals.user!;
	const [accounts, items] = await Promise.all([listAccountsFor(user), listRecurringFor(user)]);
	// Chosen accounts (`konto`, repeated); none = all.
	const known = new Set(accounts.map((a) => a.id));
	const accountIds = [...new Set(url.searchParams.getAll('konto').filter((k) => known.has(k)))];
	const days = RANGES.find((d) => String(d) === url.searchParams.get('tage')) ?? 30;
	const today = todayBerlin();
	const ids = new Set(
		accounts
			.filter((a) => !a.archivedAt && (!accountIds.length || accountIds.includes(a.id)))
			.map((a) => a.id)
	);
	const names = new Map(accounts.map((a) => [a.id, a.name]));
	// Today's due items are already booked provisionally; open ones start tomorrow.
	const rows = (
		await upcomingPayments(
			items.filter((i) => !i.archivedAt),
			ids,
			addDays(today, 1),
			addDays(today, days),
			today
		)
	).map((r) => ({
		...r,
		key: `${r.recurringId ?? r.cardId}|${r.accountId}|${r.dueDate}`,
		accountName: names.get(r.accountId) ?? '',
		// The card may not be visible to someone who only sees the giro account.
		cardId: r.cardId && names.has(r.cardId) ? r.cardId : null,
		settlement: r.cardId !== null
	}));
	return {
		rows,
		days,
		ranges: RANGES,
		accountIds,
		accountFilter: accounts
			.filter((a) => !a.archivedAt)
			.map((a) => ({ value: a.id, label: a.name, color: a.color }))
	};
};
