import { describe, expect, it } from 'vitest';
import { assignChoices, filterChoices, preselected } from './assign-options.js';

const item = (id: string, name: string, amounts: number[], extra = {}) => ({
	id,
	name,
	counterparty: null,
	amounts,
	amount: amounts.at(-1) ?? null,
	detail: 'monatlich',
	color: null,
	...extra
});

describe('assignChoices', () => {
	const items = [
		item('a', 'Zeitung', [990]),
		item('b', 'Miete', [70000]),
		item('c', 'Strom', [6500]),
		item('d', 'Autoversicherung', [4200])
	];

	it('puts the named item first, then the same amount, then the rest by name', () => {
		const choices = assignChoices(items, {
			amount: -4200,
			counterparty: 'Stadtwerke Strom GmbH',
			purpose: null
		});
		expect(choices.map((c) => [c.value, c.fit])).toEqual([
			['c', 'name'],
			['d', 'amount'],
			['b', null],
			['a', null]
		]);
		expect(preselected(choices)).toBe('c');
	});

	it('chooses nothing when no item fits', () => {
		const choices = assignChoices(items, { amount: -1, counterparty: 'Bäcker', purpose: null });
		expect(choices.every((c) => c.fit === null)).toBe(true);
		expect(preselected(choices)).toBeNull();
	});
});

describe('filterChoices', () => {
	it('finds by name and detail, case ignored', () => {
		const options = [
			{ label: 'Miete', detail: 'monatlich' },
			{ label: 'Sparrate', detail: 'monatlich · Giro → Sparbuch' }
		];
		expect(filterChoices(options, 'miete')).toHaveLength(1);
		expect(filterChoices(options, 'SPARBUCH').map((o) => o.label)).toEqual(['Sparrate']);
		expect(filterChoices(options, '  ')).toHaveLength(2);
	});
});
