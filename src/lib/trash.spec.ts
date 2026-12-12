import { describe, expect, it } from 'vitest';
import {
	MAX_SELECTION,
	daysLeft,
	expired,
	filterTrash,
	inRounds,
	orderSelection,
	parseTrashFilter,
	purgedText,
	restoredText,
	trashFilterOptions,
	trashQuery
} from './trash';

describe('trash retention', () => {
	const deleted = new Date('2026-11-01T10:00:00Z');
	it('counts the days left', () => {
		expect(daysLeft(deleted, new Date('2026-11-01T10:00:00Z'))).toBe(30);
		expect(daysLeft(deleted, new Date('2026-11-30T11:00:00Z'))).toBe(1);
		expect(daysLeft(deleted, new Date('2026-12-05T00:00:00Z'))).toBe(0);
	});
	it('expires after 30 days', () => {
		expect(expired(deleted, new Date('2026-12-01T09:59:59Z'))).toBe(false);
		expect(expired(deleted, new Date('2026-12-01T10:00:00Z'))).toBe(true);
	});
});

describe('trash filter', () => {
	const items = [
		{ id: 'a', entityType: 'booking' },
		{ id: 'b', entityType: 'tag' },
		{ id: 'c', entityType: 'booking' },
		{ id: 'd', entityType: 'rule' }
	];

	it('parses the type from the URL', () => {
		expect(parseTrashFilter('buchung')).toBe('booking');
		expect(parseTrashFilter('Dauerposten')).toBe('recurring');
		expect(parseTrashFilter('regel')).toBe('rule');
		expect(parseTrashFilter('booking')).toBeNull();
		expect(parseTrashFilter('')).toBeNull();
		expect(parseTrashFilter(null)).toBeNull();
	});

	it('builds the query back', () => {
		expect(trashQuery('goal')).toBe('art=sparziel');
		expect(trashQuery(null)).toBe('');
		expect(parseTrashFilter(trashQuery('template').slice(4))).toBe('template');
	});

	it('lists only types that occur, in a fixed order, with counts', () => {
		expect(trashFilterOptions(items)).toEqual([
			{ type: null, param: null, label: 'Alle', count: 4 },
			{ type: 'booking', param: 'buchung', label: 'Buchungen', count: 2 },
			{ type: 'tag', param: 'tag', label: 'Tags', count: 1 },
			{ type: 'rule', param: 'regel', label: 'Regeln', count: 1 }
		]);
	});

	it('keeps the chosen type with 0 once it is empty', () => {
		const options = trashFilterOptions(items, 'goal');
		expect(options.map((o) => o.type)).toEqual([null, 'booking', 'goal', 'tag', 'rule']);
		expect(options.find((o) => o.type === 'goal')?.count).toBe(0);
	});

	it('shows only "Alle" for an empty trash', () => {
		expect(trashFilterOptions([])).toEqual([{ type: null, param: null, label: 'Alle', count: 0 }]);
	});

	it('filters by type', () => {
		expect(filterTrash(items, 'booking').map((i) => i.id)).toEqual(['a', 'c']);
		expect(filterTrash(items, null)).toHaveLength(4);
	});
});

describe('selection', () => {
	const items = [{ id: 'n1' }, { id: 'n2' }, { id: 'n3' }];

	it('keeps the order of the list and counts unknown ids', () => {
		const { chosen, missing } = orderSelection(items, ['n3', 'x', 'n1', 'n1', '']);
		expect(chosen.map((i) => i.id)).toEqual(['n1', 'n3']);
		expect(missing).toBe(1);
	});

	it('takes at most MAX_SELECTION entries', () => {
		const many = Array.from({ length: MAX_SELECTION + 5 }, (_, i) => ({ id: `e${i}` }));
		const { chosen } = orderSelection(
			many,
			many.map((i) => i.id)
		);
		expect(chosen).toHaveLength(MAX_SELECTION);
	});
});

describe('restoring in rounds', () => {
	class Known extends Error {}
	const known = (e: unknown) => (e instanceof Known ? e.message : null);

	it('tries failures again once something else came back', async () => {
		// "booking" needs "category" back first, but comes first in the list.
		const back = new Set<string>();
		const calls: string[] = [];
		const { done, failed } = await inRounds(
			['booking', 'category'],
			async (x) => {
				await Promise.resolve();
				calls.push(x);
				if (x === 'booking' && !back.has('category')) throw new Known('Bezug fehlt');
				back.add(x);
				return x;
			},
			known
		);
		expect(done).toEqual(['category', 'booking']);
		expect(failed).toEqual([]);
		expect(calls).toEqual(['booking', 'category', 'booking']);
	});

	it('stops when a round brings nothing back and reports the messages', async () => {
		let calls = 0;
		const { done, failed } = await inRounds(
			['a', 'b'],
			async (x) => {
				await Promise.resolve();
				calls++;
				if (x === 'b') throw new Known('Konto fehlt');
				return x;
			},
			known
		);
		expect(done).toEqual(['a']);
		expect(failed).toEqual([{ item: 'b', message: 'Konto fehlt' }]);
		expect(calls).toBe(3);
	});

	it('rethrows unexpected errors', async () => {
		await expect(
			inRounds(
				['a'],
				async () => {
					await Promise.resolve();
					throw new TypeError('boom');
				},
				known
			)
		).rejects.toThrow('boom');
	});
});

describe('texts', () => {
	it('names one entry or counts several', () => {
		expect(restoredText(['Miete'])).toBe('„Miete“ ist wiederhergestellt.');
		expect(restoredText(['a', 'b', 'c'])).toBe('3 Einträge wiederhergestellt.');
		expect(purgedText(1)).toBe('Ein Eintrag endgültig gelöscht.');
		expect(purgedText(4)).toBe('4 Einträge endgültig gelöscht.');
	});
});
