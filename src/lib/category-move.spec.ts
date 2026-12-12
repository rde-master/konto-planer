import { describe, expect, it } from 'vitest';
import {
	EMPTY_USAGE,
	NEW_TARGET,
	budgetPlan,
	isUnused,
	moveResultText,
	moveTargets,
	usageText
} from './category-move';

describe('usageText', () => {
	it('lists what is assigned, singular and plural', () => {
		expect(usageText({ ...EMPTY_USAGE, bookings: 12, items: 1, rules: 2 })).toBe(
			'12 Buchungen, 1 Dauerposten und 2 Regeln'
		);
		expect(usageText({ ...EMPTY_USAGE, bookings: 1 })).toBe('1 Buchung');
		expect(usageText({ ...EMPTY_USAGE, payees: 1, parts: 3 })).toBe(
			'3 Buchungsteile und 1 gemerkter Empfänger'
		);
	});

	it('is empty without anything assigned', () => {
		expect(usageText(EMPTY_USAGE)).toBe('');
		expect(isUnused(EMPTY_USAGE)).toBe(true);
		expect(isUnused({ ...EMPTY_USAGE, budgets: 1 })).toBe(false);
	});
});

describe('budgetPlan', () => {
	it('keeps budgets whose account or owner the target already covers', () => {
		const plan = budgetPlan(
			[
				{ id: 'a', accountId: 'giro', ownerId: null },
				{ id: 'b', accountId: 'karte', ownerId: null },
				{ id: 'c', accountId: null, ownerId: 'anna' },
				{ id: 'd', accountId: null, ownerId: 'ben' }
			],
			[
				{ id: 'x', accountId: 'giro', ownerId: null },
				{ id: 'y', accountId: null, ownerId: 'ben' }
			]
		);
		expect(plan).toEqual({ move: ['b', 'c'], keep: ['a', 'd'] });
	});
});

describe('moveTargets', () => {
	const tree = [
		{ id: 'f', name: 'Freizeit', children: [{ id: 'a', name: 'Abos' }] },
		{ id: 'w', name: 'Wohnen', children: [{ id: 'm', name: 'Miete' }] }
	];

	it('offers a new category first, then every other category', () => {
		expect(moveTargets(tree, 'a')).toEqual([
			{ value: NEW_TARGET, label: 'Neue Kategorie …' },
			{ value: 'f', label: 'Freizeit' },
			{ value: 'w', label: 'Wohnen' },
			{ value: 'm', label: 'Wohnen › Miete' }
		]);
	});

	it('leaves out only the source, not its subcategories', () => {
		expect(moveTargets(tree, 'w').map((o) => o.value)).toEqual([NEW_TARGET, 'f', 'a', 'm']);
	});
});

describe('moveResultText', () => {
	it('names counts, source and target', () => {
		expect(
			moveResultText({
				source: 'Streaming',
				target: 'Abos',
				usage: { ...EMPTY_USAGE, bookings: 4, items: 2 },
				keptBudgets: 0,
				deleted: true
			})
		).toBe(
			'4 Buchungen und 2 Dauerposten von „Streaming“ nach „Abos“ umgezogen. „Streaming“ wurde gelöscht.'
		);
	});

	it('mentions budgets that stayed and empty sources', () => {
		expect(
			moveResultText({
				source: 'A',
				target: 'B',
				usage: EMPTY_USAGE,
				keptBudgets: 1,
				deleted: false
			})
		).toBe(
			'In „A“ war nichts zum Umziehen. Ein Budget wurde nicht übernommen, weil „B“ dort schon eins hat.'
		);
	});
});
