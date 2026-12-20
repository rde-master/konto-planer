// Overview of the recurring items: monthly sums per account and per category. Every amount is a
// monthly equivalent (a yearly 120 € counts 10 €) of the items running today.
import {
	effectOn,
	isPausedOn,
	monthlyEquivalent,
	type CustomUnit,
	type Interval,
	type RecurringKind
} from './recurring.js';

type Account = { id: string; name: string; color: string; level: string | null };

export type DashboardItem = {
	id: string;
	kind: RecurringKind;
	accountId: string;
	targetAccountId: string | null;
	interval: Interval;
	customEvery: number | null;
	customUnit: CustomUnit | null;
	amount: number | null;
	nextDue: string | null;
	pauseFrom: string | null;
	pauseUntil: string | null;
	archivedAt: Date | string | null;
	account: Account;
	targetAccount: Account | null;
	category: { name: string; color: string | null; parentName: string | null } | null;
};

/**
 * Directions of an item: −1 = expense, +1 = income. On one account its effect there (none if it
 * does not touch it); across all accounts a transfer is both – an expense on the visible account
 * it leaves and income on the visible account it arrives at (they do not cancel out).
 * `transfers` false ("Umbuchungen mitzählen" off): a transfer has no side at all.
 */
export function sidesOn(
	item: Pick<DashboardItem, 'kind' | 'accountId' | 'targetAccountId'> & {
		account: Pick<Account, 'level'>;
		targetAccount: Pick<Account, 'level'> | null;
	},
	accountId: string | null,
	transfers = true
): (-1 | 1)[] {
	if (item.kind === 'transfer' && !transfers) return [];
	if (accountId) {
		const effect = Math.sign(effectOn(item, accountId, 1));
		return effect ? [effect as -1 | 1] : [];
	}
	if (item.kind === 'expense') return [-1];
	if (item.kind === 'income') return [1];
	const sides: (-1 | 1)[] = [];
	if (item.account.level !== null) sides.push(-1);
	if (item.targetAccount && item.targetAccount.level !== null) sides.push(1);
	return sides;
}

/** Has due dates ahead, is not archived and not paused today: counts for the monthly sums. */
export function isRunning(item: DashboardItem, today: string): boolean {
	return !item.archivedAt && item.nextDue !== null && !isPausedOn(item, today);
}

export type AccountTotals = {
	id: string;
	name: string;
	color: string;
	/** Items of the account that are not archived (running, paused or ended). */
	count: number;
	/**
	 * Income including transfers from other accounts (a transfer is income where it arrives) –
	 * only if transfers count (`accountTotals(…, transfers)`); the same for `expense`.
	 */
	income: number;
	/** Expenses including transfers to other accounts. */
	expense: number;
	/** The transfers in `income` and `expense`. */
	transferIn: number;
	transferOut: number;
	/** What is left per month: income minus expenses. */
	net: number;
	/**
	 * Credit cards debited from this account: what their items cost per month (positive = the
	 * account pays it). Included in `expense` (or `income`) and `net`.
	 */
	cards: CardShare[];
	/** The card debits in `expense`. */
	cardOut: number;
};

export type CardShare = { id: string; name: string; color: string; count: number; amount: number };

/** A visible account for the dashboard: credit cards name the account their bills come from. */
export type DashboardAccount = {
	id: string;
	name: string;
	color: string;
	type: string;
	settlementAccountId: string | null;
};

function emptyTotals(account: Pick<Account, 'id' | 'name' | 'color'>): AccountTotals {
	return {
		id: account.id,
		name: account.name,
		color: account.color,
		count: 0,
		income: 0,
		expense: 0,
		transferIn: 0,
		transferOut: 0,
		net: 0,
		cards: [],
		cardOut: 0
	};
}

/**
 * Monthly sums of every visible account with items, in name order. A credit card whose
 * settlement account is visible has no card of its own: what its items cost per month is
 * debited from the settlement account and shown there (`cards`). `transfers` false: transfers
 * are counted as items of the account but not in its sums.
 */
export function accountTotals(
	items: DashboardItem[],
	today: string,
	accounts: DashboardAccount[] = [],
	transfers = true
): AccountTotals[] {
	const byId = new Map<string, AccountTotals>();
	for (const item of items) {
		if (item.archivedAt) continue;
		for (const account of [item.account, item.targetAccount]) {
			if (!account || account.level === null) continue;
			const t = byId.get(account.id) ?? emptyTotals(account);
			t.count++;
			if (isRunning(item, today) && (transfers || item.kind !== 'transfer')) {
				const monthly = monthlyEquivalent(effectOn(item, account.id, item.amount ?? 0), item);
				// A transfer is income on the receiving and an expense on the paying account.
				if (monthly > 0) t.income += monthly;
				else t.expense -= monthly;
				if (item.kind === 'transfer') {
					if (monthly > 0) t.transferIn += monthly;
					else t.transferOut -= monthly;
				}
				t.net += monthly;
			}
			byId.set(account.id, t);
		}
	}
	const visible = new Map(accounts.map((a) => [a.id, a]));
	for (const card of accounts) {
		const t = byId.get(card.id);
		const settlement = card.settlementAccountId ? visible.get(card.settlementAccountId) : null;
		if (card.type !== 'kreditkarte' || !t || !settlement) continue;
		byId.delete(card.id);
		const s = byId.get(settlement.id) ?? emptyTotals(settlement);
		// The bill takes the card's balance of the month: its expenses less its income.
		s.cards.push({ id: t.id, name: t.name, color: t.color, count: t.count, amount: -t.net });
		if (t.net < 0) {
			s.expense -= t.net;
			s.cardOut -= t.net;
		} else s.income += t.net;
		s.net += t.net;
		byId.set(settlement.id, s);
	}
	for (const t of byId.values()) t.cards.sort((a, b) => a.name.localeCompare(b.name, 'de'));
	return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name, 'de'));
}

export type Totals = {
	income: number;
	expense: number;
	net: number;
	/** Expenses in per cent of the income (whole numbers); null without income. */
	quota: number | null;
	running: number;
};

/**
 * Income and expenses of all visible accounts together. A transfer counts as an expense where it
 * leaves and as income where it arrives (`sidesOn()`) – if transfers count (`transfers`).
 */
export function overallTotals(items: DashboardItem[], today: string, transfers = true): Totals {
	let income = 0;
	let expense = 0;
	let running = 0;
	for (const item of items) {
		if (!isRunning(item, today)) continue;
		running++;
		const monthly = monthlyEquivalent(item.amount ?? 0, item);
		for (const side of sidesOn(item, null, transfers)) {
			if (side > 0) income += monthly;
			else expense += monthly;
		}
	}
	return {
		income,
		expense,
		net: income - expense,
		quota: income > 0 ? Math.round((expense / income) * 100) : null,
		running
	};
}

export type CategoryTotal = {
	/** Name of the main category; null = without category ("Umbuchungen" for `transfer`). */
	name: string | null;
	/** Transfers without a category: one entry of their own instead of "Ohne Kategorie". */
	transfer?: boolean;
	color: string;
	amount: number;
	count: number;
	/** Sums of the subcategories, largest first ("allgemein" = the main category itself). */
	subs: { name: string; amount: number; count: number }[];
};

/** Key of the entry of transfers without a category (no category name is empty). */
const TRANSFER_KEY = '';

/**
 * Monthly sums of the running expenses (or income) per main category, largest first. Transfers
 * count with their category where they leave (expenses) and where they arrive (income); those
 * without a category form the entry "Umbuchungen" after the categories. `transfers` false
 * leaves transfers out.
 */
export function categoryTotals(
	items: DashboardItem[],
	kind: 'expense' | 'income',
	today: string,
	transfers = true
): CategoryTotal[] {
	const byName = new Map<string | null, CategoryTotal>();
	const wanted = kind === 'expense' ? -1 : 1;
	for (const item of items) {
		if (!isRunning(item, today) || !sidesOn(item, null, transfers).includes(wanted)) continue;
		const main = item.category ? (item.category.parentName ?? item.category.name) : null;
		const transfer = item.kind === 'transfer' && main === null;
		const key = transfer ? TRANSFER_KEY : main;
		const t = byName.get(key) ?? {
			name: transfer ? 'Umbuchungen' : main,
			...(transfer ? { transfer: true } : {}),
			color: main ? (item.category?.color ?? 'gray') : transfer ? 'indigo' : 'gray',
			amount: 0,
			count: 0,
			subs: []
		};
		const monthly = monthlyEquivalent(item.amount ?? 0, item);
		t.amount += monthly;
		t.count++;
		if (main) {
			const subName = item.category?.parentName ? item.category.name : 'allgemein';
			const sub = t.subs.find((s) => s.name === subName);
			if (sub) {
				sub.amount += monthly;
				sub.count++;
			} else t.subs.push({ name: subName, amount: monthly, count: 1 });
		}
		byName.set(key, t);
	}
	for (const t of byName.values()) t.subs.sort((a, b) => b.amount - a.amount);
	// Transfers without a category, then without category last, whatever their size.
	const rank = (t: CategoryTotal) => (t.name === null ? 2 : t.transfer ? 1 : 0);
	return [...byName.values()].sort((a, b) => rank(a) - rank(b) || b.amount - a.amount);
}

/** Share of a part in whole per cent (0 without a total). */
export function share(part: number, total: number): number {
	return total > 0 ? Math.round((part / total) * 100) : 0;
}
