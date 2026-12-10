import { describe, expect, it } from 'vitest';
import {
	DEFAULT_FLOW_OPTIONS,
	TARGET_NODES,
	categoryTargets,
	distribute,
	movesOf,
	parseBreakdown,
	parseFlowOptions,
	payeeChoices,
	payeeTargets,
	withTargets
} from './flow-breakdown.js';
import { FLOW_NODES, buildFlow, type FlowAccount, type FlowMove } from './money-flow.js';

const expense = (amount: number, extra: Partial<FlowMove> = {}): FlowMove => ({
	accountId: 'giro',
	date: '2026-11-10',
	amount,
	kind: 'expense',
	otherId: null,
	...extra
});

const CATEGORIES = [
	{ id: 'food', name: 'Lebensmittel', color: 'green', parentId: null },
	{ id: 'bread', name: 'Bäckerei', color: null, parentId: 'food' },
	{ id: 'market', name: 'Supermarkt', color: null, parentId: 'food' },
	{ id: 'home', name: 'Wohnen', color: 'blue', parentId: null },
	{ id: 'fun', name: 'Freizeit', color: 'purple', parentId: null }
];

describe('options', () => {
	it('parses the URL value with a fallback', () => {
		expect(parseBreakdown('kategorien', 'none')).toBe('category');
		expect(parseBreakdown('empfaenger', 'none')).toBe('payee');
		expect(parseBreakdown('gesamt', 'payee')).toBe('none');
		expect(parseBreakdown(null, 'payee')).toBe('payee');
		expect(parseBreakdown('quatsch', 'category')).toBe('category');
	});

	it('checks stored options', () => {
		expect(parseFlowOptions(null)).toEqual(DEFAULT_FLOW_OPTIONS);
		expect(
			parseFlowOptions({
				breakdown: 'payee',
				top: 5,
				payees: ['p:netflix', 'g:1', 'p:netflix', 'x:bad', 7],
				subcategories: true
			})
		).toEqual({ breakdown: 'payee', top: 5, payees: ['p:netflix', 'g:1'], subcategories: true });
		expect(parseFlowOptions({ breakdown: 'odd', top: 4 })).toEqual(DEFAULT_FLOW_OPTIONS);
	});
});

describe('categoryTargets', () => {
	const moves = [
		expense(-3000, { shares: [{ categoryId: 'bread', amount: -3000 }] }),
		expense(-5000, {
			shares: [
				{ categoryId: 'market', amount: -4000 },
				{ categoryId: 'fun', amount: -1000 }
			]
		}),
		expense(-90000, { shares: [{ categoryId: 'home', amount: -90000 }] }),
		expense(-700),
		expense(-20000, { everyday: true }),
		expense(5000, { shares: [{ categoryId: 'fun', amount: 5000 }] })
	];

	it('sums main categories, split parts on their own, tiny ones put together', () => {
		expect(categoryTargets(moves, CATEGORIES, { top: 8, subcategories: false })).toEqual([
			{ id: 'exp:c:home', label: 'Wohnen', color: 'blue', amount: 90000 },
			{ id: 'exp:c:food', label: 'Lebensmittel', color: 'green', amount: 7000 },
			// 1 % of the expenses: its label would lie on top of the others.
			{ id: TARGET_NODES.rest, label: 'Weitere Kategorien', color: 'gray', amount: 1000 },
			{ id: TARGET_NODES.everyday, label: 'Alltagsausgaben', color: 'gray', amount: 20000 },
			{ id: TARGET_NODES.none, label: 'Ohne Kategorie', color: 'gray', amount: 700 }
		]);
	});

	it('shows subcategories with the colour of the main category and puts the rest together', () => {
		const targets = categoryTargets(moves, CATEGORIES, { top: 2, subcategories: true });
		expect(targets.map((t) => [t.label, t.amount, t.color])).toEqual([
			['Wohnen', 90000, 'blue'],
			['Lebensmittel › Supermarkt', 4000, 'green'],
			['Weitere Kategorien', 4000, 'gray'],
			['Alltagsausgaben', 20000, 'gray'],
			['Ohne Kategorie', 700, 'gray']
		]);
	});
});

describe('payeeTargets', () => {
	const moves = [
		expense(-1000, { payee: 'Bäckerei Korn' }),
		expense(-1200, { payee: 'BÄCKEREI KORN' }),
		expense(-5000, { payee: 'Stadtwerke' }),
		expense(-300, { payee: 'Kiosk' }),
		expense(-400, { payee: 'Zeitung' }),
		expense(-900, { payee: 'Bio Markt' }),
		expense(-100),
		expense(-8000, { everyday: true })
	];

	it('keeps the largest, the chosen ones always, and puts the rest together', () => {
		const targets = payeeTargets(moves, [], { top: 2, payees: ['p:kiosk'] });
		expect(targets.map((t) => [t.id, t.label, t.amount])).toEqual([
			['exp:p:stadtwerke', 'Stadtwerke', 5000],
			['exp:p:bäckerei korn', expect.stringMatching(/bäckerei korn/i), 2200],
			['exp:p:kiosk', 'Kiosk', 300],
			[TARGET_NODES.rest, 'Weitere Empfänger', 1400],
			[TARGET_NODES.everyday, 'Alltagsausgaben', 8000]
		]);
	});

	it('counts names put together as one payee', () => {
		const targets = payeeTargets(
			moves,
			[{ id: 'g1', name: 'Lädchen', keys: ['kiosk', 'zeitung'] }],
			{
				top: 1,
				payees: ['g:g1']
			}
		);
		expect(targets.slice(0, 2).map((t) => [t.id, t.label, t.amount])).toEqual([
			['exp:p:stadtwerke', 'Stadtwerke', 5000],
			['exp:g:g1', 'Lädchen', 700]
		]);
	});

	it('lists the payees to choose from without everyday spending', () => {
		expect(payeeChoices(moves, []).map((c) => c.id)).toEqual([
			'p:stadtwerke',
			'p:bäckerei korn',
			'p:bio markt',
			'p:zeitung',
			'p:kiosk'
		]);
	});
});

describe('distribute', () => {
	it('shares out exactly', () => {
		expect(distribute(100, [1, 1, 1])).toEqual([34, 33, 33]);
		expect(distribute(10, [0, 5, 5])).toEqual([0, 5, 5]);
		expect(distribute(10, [0, 0])).toEqual([0, 0]);
		expect(distribute(0, [1])).toEqual([0]);
	});
});

describe('withTargets', () => {
	it('fans out what flows into "Ausgaben"', () => {
		const accounts: FlowAccount[] = [
			{ id: 'giro', name: 'Giro', type: 'giro', color: 'blue', visible: true }
		];
		const moves: FlowMove[] = [
			{ accountId: 'giro', date: '2026-11-01', amount: 300000, kind: 'salary', otherId: null },
			expense(-60000, { payee: 'Miete GmbH' }),
			expense(-30000, { payee: 'Stadtwerke' })
		];
		const graph = buildFlow(accounts, moves, 'giro', 3);
		const fanned = withTargets(
			graph,
			payeeTargets(movesOf(moves, graph), [], { top: 8, payees: [] })
		);
		const out = fanned.links.filter((l) => l.from === FLOW_NODES.expenses);
		expect(out.map((l) => [l.to, l.amount])).toEqual([
			['exp:p:miete gmbh', 20000],
			['exp:p:stadtwerke', 10000]
		]);
		expect(fanned.nodes.find((n) => n.id === 'exp:p:stadtwerke')?.label).toBe('Stadtwerke');
		// Nothing to fan out: the graph stays as it is.
		expect(withTargets(graph, [])).toBe(graph);
	});
});
