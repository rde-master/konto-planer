// "Finanzfluss": where the expenses go – by category or by payee. The node "Ausgaben" of the
// flow diagram fans out into one more column. Pure; the server puts payee and categories on the
// moves (`FlowMove.payee`, `FlowMove.shares`) and stores the user's choice (`FlowOptions`).
import { FLOW_NODES, type FlowGraph, type FlowMove, type FlowNode } from './money-flow.js';
import { payeeTotals, type PayeeGroupInfo } from './payees.js';

export const BREAKDOWNS = ['none', 'category', 'payee'] as const;
export type Breakdown = (typeof BREAKDOWNS)[number];

/** Value of `aufteilung` in the URL. */
export const BREAKDOWN_PARAMS: Record<Breakdown, string> = {
	none: 'gesamt',
	category: 'kategorien',
	payee: 'empfaenger'
};
export const BREAKDOWN_LABELS: Record<Breakdown, string> = {
	none: 'Gesamt',
	category: 'Kategorien',
	payee: 'Empfänger'
};

export function parseBreakdown(value: string | null, fallback: Breakdown): Breakdown {
	return BREAKDOWNS.find((b) => BREAKDOWN_PARAMS[b] === value) ?? fallback;
}

/** Choices for "höchstens … einzeln". */
export const TOP_CHOICES = [0, 3, 5, 8, 10, 15] as const;
export const DEFAULT_TOP = 8;
/** Smaller shares are put together (their labels would lie on top of each other). */
export const MIN_SHARE = 0.02;
/** Payees the user can pick to be shown always. */
export const MAX_CHOSEN = 30;

/** Settings of the user (`users.flow_options`). */
export type FlowOptions = {
	/** What the page shows without `aufteilung` in the URL. */
	breakdown: Breakdown;
	/** The largest payees or categories shown on their own; the rest is put together. */
	top: number;
	/** Payee rows (`p:<key>`, `g:<group id>`) always shown on their own. */
	payees: string[];
	/** Subcategories on their own instead of their main category. */
	subcategories: boolean;
};

export const DEFAULT_FLOW_OPTIONS: FlowOptions = {
	breakdown: 'none',
	top: DEFAULT_TOP,
	payees: [],
	subcategories: false
};

/** Stored or sent options, checked; anything unknown falls back to the default. */
export function parseFlowOptions(raw: unknown): FlowOptions {
	const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
	const top = Number(o.top);
	return {
		breakdown: BREAKDOWNS.includes(o.breakdown as Breakdown)
			? (o.breakdown as Breakdown)
			: DEFAULT_FLOW_OPTIONS.breakdown,
		top: (TOP_CHOICES as readonly number[]).includes(top) ? top : DEFAULT_TOP,
		payees: Array.isArray(o.payees)
			? [
					...new Set(
						o.payees.filter(
							(p): p is string => typeof p === 'string' && /^[pg]:/.test(p) && p.length <= 300
						)
					)
				].slice(0, MAX_CHOSEN)
			: [],
		subcategories: o.subcategories === true
	};
}

export type BreakdownCategory = {
	id: string;
	name: string;
	/** Colour name of the main category. */
	color: string | null;
	parentId: string | null;
};

/** Ids of the nodes behind "Ausgaben". */
export const TARGET_NODES = {
	rest: 'exp:rest',
	none: 'exp:none',
	everyday: 'exp:everyday'
} as const;

export type ExpenseTarget = {
	id: string;
	label: string;
	color: string;
	/** Cents over the whole period (positive). */
	amount: number;
};

/** Colours of payee nodes, one after the other (payees have no colour of their own). */
const PAYEE_COLORS = ['red', 'orange', 'pink', 'purple', 'indigo', 'teal', 'brown', 'blue'];

/** Expenses of the moves: negative amounts that are no transfers. */
function expenses(moves: FlowMove[]): FlowMove[] {
	return moves.filter((m) => m.kind === 'expense' && m.amount < 0);
}

/**
 * The largest `top` entries with at least `MIN_SHARE` of `total`, the chosen ones always; the
 * others put together into one entry. `entries` largest first.
 */
function keepLargest(
	entries: ExpenseTarget[],
	top: number,
	chosen: Set<string>,
	rest: { id: string; label: string },
	total: number
): ExpenseTarget[] {
	const kept: ExpenseTarget[] = [];
	let others = 0;
	let auto = 0;
	for (const e of entries) {
		if (chosen.has(e.id)) kept.push(e);
		else if (auto < top && e.amount >= total * MIN_SHARE) {
			kept.push(e);
			auto++;
		} else others += e.amount;
	}
	if (others > 0) kept.push({ ...rest, color: 'gray', amount: others });
	return kept;
}

/**
 * Where the expenses of the moves went, by category: the main category (or the subcategory
 * with `subcategories`), split bookings by their parts. Without category: "Ohne Kategorie";
 * planned everyday spending: "Alltagsausgaben".
 */
export function categoryTargets(
	moves: FlowMove[],
	categories: BreakdownCategory[],
	options: Pick<FlowOptions, 'top' | 'subcategories'>
): ExpenseTarget[] {
	const byId = new Map(categories.map((c) => [c.id, c]));
	const sums = new Map<string, number>();
	const add = (id: string, cents: number) => sums.set(id, (sums.get(id) ?? 0) + cents);
	for (const m of expenses(moves)) {
		if (m.everyday) {
			add(TARGET_NODES.everyday, -m.amount);
			continue;
		}
		for (const s of m.shares ?? [{ categoryId: null, amount: m.amount }]) {
			const c = s.categoryId ? byId.get(s.categoryId) : undefined;
			const target = !c
				? TARGET_NODES.none
				: options.subcategories || !c.parentId
					? `exp:c:${c.id}`
					: `exp:c:${c.parentId}`;
			add(target, -s.amount);
		}
	}
	const label = (id: string) => {
		if (id === TARGET_NODES.none) return 'Ohne Kategorie';
		if (id === TARGET_NODES.everyday) return 'Alltagsausgaben';
		const c = byId.get(id.slice(6))!;
		const parent = c.parentId ? byId.get(c.parentId) : undefined;
		return parent ? `${parent.name} › ${c.name}` : c.name;
	};
	const color = (id: string) => {
		const c = byId.get(id.slice(6));
		if (!c) return 'gray';
		return (c.parentId ? byId.get(c.parentId)?.color : c.color) ?? 'gray';
	};
	const entries = [...sums]
		.filter(
			([id, amount]) => amount > 0 && (id.startsWith('exp:c:') ? byId.has(id.slice(6)) : true)
		)
		.map(([id, amount]) => ({ id, label: label(id), color: color(id), amount }))
		.sort((a, b) => b.amount - a.amount || a.label.localeCompare(b.label, 'de'));
	// Without category and everyday spending stay on their own: they say something.
	const special = entries.filter((e) => !e.id.startsWith('exp:c:'));
	const named = entries.filter((e) => e.id.startsWith('exp:c:'));
	return [
		...keepLargest(
			named,
			options.top,
			new Set(),
			{ id: TARGET_NODES.rest, label: 'Weitere Kategorien' },
			entries.reduce((sum, e) => sum + e.amount, 0)
		),
		...special
	];
}

/**
 * Where the expenses of the moves went, by payee – names put together in the payee report count
 * as one. The chosen payees always, the `top` largest of the others; the rest as "Weitere
 * Empfänger". Planned everyday spending: "Alltagsausgaben".
 */
export function payeeTargets(
	moves: FlowMove[],
	groups: PayeeGroupInfo[],
	options: Pick<FlowOptions, 'top' | 'payees'>
): ExpenseTarget[] {
	const paid = expenses(moves);
	const everyday = paid.filter((m) => m.everyday).reduce((s, m) => s - m.amount, 0);
	const totals = payeeTotals(
		paid
			.filter((m) => !m.everyday)
			.map((m) => ({ date: m.date, amount: m.amount, name: m.payee ?? null, internal: false })),
		groups
	);
	const entries = totals.map((t, i) => ({
		id: `exp:${t.id}`,
		label: t.label,
		color: t.id === 'p:' ? 'gray' : PAYEE_COLORS[i % PAYEE_COLORS.length],
		amount: t.paid
	}));
	const kept = keepLargest(
		entries,
		options.top,
		new Set(options.payees.map((p) => `exp:${p}`)),
		{ id: TARGET_NODES.rest, label: 'Weitere Empfänger' },
		entries.reduce((sum, e) => sum + e.amount, 0) + everyday
	);
	if (everyday > 0)
		kept.push({
			id: TARGET_NODES.everyday,
			label: 'Alltagsausgaben',
			color: 'gray',
			amount: everyday
		});
	return kept;
}

/**
 * Distributes `total` cents by the weights so that the parts add up exactly (largest
 * remainder). All 0 without weight.
 */
export function distribute(total: number, weights: number[]): number[] {
	const sum = weights.reduce((s, w) => s + Math.max(0, w), 0);
	if (sum <= 0 || total <= 0) return weights.map(() => 0);
	const exact = weights.map((w) => (Math.max(0, w) * total) / sum);
	const out = exact.map(Math.floor);
	let left = total - out.reduce((s, v) => s + v, 0);
	const order = exact
		.map((v, i) => ({ i, r: v - Math.floor(v) }))
		.sort((a, b) => b.r - a.r || a.i - b.i);
	for (const { i } of order) {
		if (left <= 0) break;
		out[i]++;
		left--;
	}
	return out;
}

/**
 * The graph with "Ausgaben" fanned out into the targets. What flows into "Ausgaben" per month
 * is shared out in the proportion of the targets, so the diagram stays consistent; targets
 * that get nothing are left out.
 */
export function withTargets(graph: FlowGraph, targets: ExpenseTarget[]): FlowGraph {
	const total = graph.links
		.filter((l) => l.to === FLOW_NODES.expenses)
		.reduce((s, l) => s + l.amount, 0);
	if (!total || !targets.length) return graph;
	const parts = distribute(
		total,
		targets.map((t) => t.amount)
	);
	const links = [...graph.links];
	const nodes: FlowNode[] = [...graph.nodes];
	targets.forEach((t, i) => {
		if (parts[i] <= 0) return;
		links.push({ from: FLOW_NODES.expenses, to: t.id, amount: parts[i] });
		nodes.push({ id: t.id, label: t.label, color: t.color, accountId: null, amount: parts[i] });
	});
	return { ...graph, nodes, links };
}

/** Moves of the accounts the diagram shows (the expenses of other accounts are not in it). */
export function movesOf(moves: FlowMove[], graph: FlowGraph): FlowMove[] {
	const reached = new Set(graph.reached);
	return moves.filter((m) => reached.has(m.accountId));
}

export type PayeeChoice = { id: string; label: string; amount: number };

/** Payees to pick in the settings: those of the moves, largest first (cents over the moves). */
export function payeeChoices(
	moves: FlowMove[],
	groups: PayeeGroupInfo[],
	limit = 60
): PayeeChoice[] {
	return payeeTotals(
		expenses(moves)
			.filter((m) => !m.everyday && m.payee)
			.map((m) => ({ date: m.date, amount: m.amount, name: m.payee ?? null, internal: false })),
		groups
	)
		.slice(0, limit)
		.map((t) => ({ id: t.id, label: t.label, amount: t.paid }));
}
