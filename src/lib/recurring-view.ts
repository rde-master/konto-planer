// The list of one account's recurring items (or of every account) seen from above: what falls
// due in the next twelve months, and tiles of the categories with their monthly sums.
import { nextBankDay } from './bank-calendar.js';
import {
	addDays,
	addMonths,
	amountOn,
	dueDates,
	monthlyEquivalent,
	type AmountEntry,
	type Schedule
} from './recurring.js';
import { isRunning, sidesOn, type CardShare, type DashboardItem } from './recurring-dashboard.js';
import { NO_CATEGORY } from './recurring-list.js';

export type ViewItem = DashboardItem & Schedule & { amounts: AmountEntry[] };

export type OutlookMonth = { month: string; expense: number; income: number };

/**
 * What falls due per month, from the current month on (whole months, also what is already
 * past in the current one): every due date of the items not archived, moved to the next bank
 * day, with the amount valid on that day. Transfers count as expense where they leave and as
 * income where they arrive – across all accounts both (`sidesOn()`); not at all with
 * `transfers` false ("Umbuchungen mitzählen" off).
 */
export function dueOutlook(
	items: ViewItem[],
	accountId: string | null,
	today: string,
	months = 12,
	transfers = true
): OutlookMonth[] {
	const first = `${today.slice(0, 7)}-01`;
	const out: OutlookMonth[] = Array.from({ length: months }, (_, i) => ({
		month: addMonths(first, i).slice(0, 7),
		expense: 0,
		income: 0
	}));
	const index = new Map(out.map((m, i) => [m.month, i]));
	const last = addDays(addMonths(first, months), -1);
	for (const item of items) {
		const sides = sidesOn(item, accountId, transfers);
		if (item.archivedAt || !sides.length) continue;
		// A due date at the end of the month before may move into the first month.
		for (const date of dueDates(item, addDays(first, -5), last)) {
			const i = index.get(nextBankDay(date).slice(0, 7));
			if (i === undefined) continue;
			const amount = amountOn(item.amounts, date) ?? 0;
			for (const side of sides) {
				if (side < 0) out[i].expense += amount;
				else out[i].income += amount;
			}
		}
	}
	return out;
}

// Own short names: browsers and Node do not agree on "Dez" or "Dez.".
const MONTHS = [
	'Jan.',
	'Feb.',
	'März',
	'Apr.',
	'Mai',
	'Juni',
	'Juli',
	'Aug.',
	'Sep.',
	'Okt.',
	'Nov.',
	'Dez.'
];

/** "Dez.", in January and in the first month with the year: "Jan. 27". */
export function outlookLabel(month: string, first: boolean): string {
	const [y, m] = month.split('-').map(Number);
	const name = MONTHS[m - 1];
	return first || m === 1 ? `${name} ${String(y).slice(2)}` : name;
}

const LONG = [
	'Januar',
	'Februar',
	'März',
	'April',
	'Mai',
	'Juni',
	'Juli',
	'August',
	'September',
	'Oktober',
	'November',
	'Dezember'
];

/** "März 2027". */
export function monthTitle(month: string): string {
	const [y, m] = month.split('-').map(Number);
	return `${LONG[m - 1]} ${y}`;
}

/** The month with the most expenses (the earliest of equals); null without any. */
export function peakMonth(months: OutlookMonth[]): OutlookMonth | null {
	let best: OutlookMonth | null = null;
	for (const m of months) if (m.expense > 0 && (!best || m.expense > best.expense)) best = m;
	return best;
}

export type TileSide = 'expense' | 'income';

export type Tile = {
	key: string;
	/** `transfer`: transfers without a category. */
	type: 'category' | 'transfer' | 'card';
	/** Name of the main category (null = without category); the card's or "Umbuchungen" else. */
	name: string | null;
	color: string;
	/** Monthly equivalent of the running items, positive. */
	amount: number;
	/** Items of the tile that are not archived (also paused and ended ones). */
	count: number;
	/** The credit card a card tile opens. */
	cardId?: string;
	/** False: the tile's sum is not part of the total (transfers when they do not count). */
	counted?: boolean;
	/**
	 * Subcategories of a category tile, largest first (name null = items on the main category
	 * itself); empty for other tiles.
	 */
	subs: TileSub[];
};

export type TileSub = { name: string | null; amount: number; count: number };

export type TileGroup = { side: TileSide; total: number; tiles: Tile[] };

const ORDER: Record<Tile['type'], number> = { category: 0, transfer: 1, card: 2 };

/**
 * Tiles of the main categories, separately for expenses and income, with their monthly sums.
 * A transfer is an expense where it leaves and income where it arrives – across all accounts
 * both (`sidesOn()`) – in the tile of its category; transfers without a category share the tile
 * "Umbuchungen". `cards`: credit cards debited from the account (their monthly balance, as on
 * the account's card). `transfers` false ("Umbuchungen mitzählen" off): every transfer is in the
 * tile "Umbuchungen", whose sum is not part of the total (`counted: false`).
 */
export function categoryTiles(
	items: ViewItem[],
	accountId: string | null,
	today: string,
	cards: CardShare[] = [],
	transfers = true
): TileGroup[] {
	const groups = new Map<TileSide, Map<string, Tile>>();
	const tileOf = (side: TileSide, key: string, make: () => Tile) => {
		const bySide = groups.get(side) ?? new Map<string, Tile>();
		groups.set(side, bySide);
		const tile = bySide.get(key) ?? make();
		bySide.set(key, tile);
		return tile;
	};
	const addTo = (item: ViewItem, side: TileSide, main: string | null, transfer: boolean) => {
		const tile = transfer
			? tileOf(side, 'transfer', () => ({
					key: `${side}:transfer`,
					type: 'transfer',
					name: 'Umbuchungen',
					color: 'indigo',
					amount: 0,
					count: 0,
					subs: [],
					...(transfers ? {} : { counted: false })
				}))
			: tileOf(side, main ?? NO_CATEGORY, () => ({
					key: `${side}:${main ?? NO_CATEGORY}`,
					type: 'category',
					name: main,
					color: main ? (item.category?.color ?? 'gray') : 'gray',
					amount: 0,
					count: 0,
					subs: []
				}));
		const monthly = isRunning(item, today) ? monthlyEquivalent(item.amount ?? 0, item) : 0;
		tile.count++;
		tile.amount += monthly;
		if (!transfer && main) {
			const name = item.category?.parentName ? item.category.name : null;
			const sub = tile.subs.find((s) => s.name === name);
			if (sub) {
				sub.amount += monthly;
				sub.count++;
			} else tile.subs.push({ name, amount: monthly, count: 1 });
		}
	};
	for (const item of items) {
		if (item.archivedAt) continue;
		const main = item.category ? (item.category.parentName ?? item.category.name) : null;
		const transfer = item.kind === 'transfer' && (main === null || !transfers);
		for (const effect of sidesOn(item, accountId))
			addTo(item, effect < 0 ? 'expense' : 'income', main, transfer);
	}
	for (const card of cards) {
		if (!card.amount && !card.count) continue;
		const side: TileSide = card.amount >= 0 ? 'expense' : 'income';
		tileOf(side, `card:${card.id}`, () => ({
			key: `${side}:card:${card.id}`,
			type: 'card',
			name: card.name,
			color: card.color,
			amount: Math.abs(card.amount),
			count: card.count,
			cardId: card.id,
			subs: []
		}));
	}
	return (['expense', 'income'] as const)
		.filter((side) => groups.has(side))
		.map((side) => {
			const tiles = [...groups.get(side)!.values()].sort(
				(a, b) =>
					ORDER[a.type] - ORDER[b.type] ||
					// Without category after the categories, whatever its size.
					Number(a.type === 'category' && a.name === null) -
						Number(b.type === 'category' && b.name === null) ||
					b.amount - a.amount ||
					(a.name ?? '').localeCompare(b.name ?? '', 'de')
			);
			for (const t of tiles)
				t.subs.sort(
					(a, b) =>
						// The main category itself after its subcategories.
						Number(a.name === null) - Number(b.name === null) ||
						b.amount - a.amount ||
						(a.name ?? '').localeCompare(b.name ?? '', 'de')
				);
			return {
				side,
				total: tiles.reduce((s, t) => s + (t.counted === false ? 0 : t.amount), 0),
				tiles
			};
		});
}
