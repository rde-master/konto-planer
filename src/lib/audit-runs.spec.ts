import { describe, expect, it } from 'vitest';
import { groupRuns, RUN_GAP_MS, sameKind, type RunEntry } from './audit-runs.js';

const base = new Date('2026-12-12T10:00:00Z').getTime();

function entry(id: number, secondsAgo: number, over: Partial<RunEntry> = {}) {
	return {
		id,
		at: new Date(base - secondsAgo * 1000),
		actorId: 'u1',
		actorName: 'Erika',
		entityType: 'account',
		action: 'update',
		entityLabel: 'Kreditkarte',
		...over
	};
}

const ids = (runs: { id: number }[][]) => runs.map((run) => run.map((e) => e.id));

describe('groupRuns', () => {
	it('collapses consecutive identical entries into one run', () => {
		const entries = Array.from({ length: 10 }, (_, i) => entry(10 - i, i * 5));
		expect(ids(groupRuns(entries))).toEqual([[10, 9, 8, 7, 6, 5, 4, 3, 2, 1]]);
	});

	it('keeps single entries as runs of one and the order intact', () => {
		const entries = [
			entry(5, 0),
			entry(4, 1, { entityLabel: 'Giro' }),
			entry(3, 2),
			entry(2, 3),
			entry(1, 4, { action: 'create' })
		];
		expect(ids(groupRuns(entries))).toEqual([[5], [4], [3, 2], [1]]);
	});

	it('only groups neighbours: another entry in between ends the run', () => {
		const entries = [entry(3, 0), entry(2, 1, { entityType: 'booking' }), entry(1, 2)];
		expect(ids(groupRuns(entries))).toEqual([[3], [2], [1]]);
	});

	it('needs the same actor, action, area and object name', () => {
		const a = entry(1, 0);
		expect(sameKind(a, entry(2, 0))).toBe(true);
		expect(sameKind(a, entry(2, 0, { actorId: 'u2' }))).toBe(false);
		expect(sameKind(a, entry(2, 0, { actorName: 'Lena' }))).toBe(false);
		expect(sameKind(a, entry(2, 0, { action: 'delete' }))).toBe(false);
		expect(sameKind(a, entry(2, 0, { entityType: 'booking' }))).toBe(false);
		expect(sameKind(a, entry(2, 0, { entityLabel: 'Giro' }))).toBe(false);
	});

	it('groups anonymous entries with the same name (failed logins)', () => {
		const anon = { actorId: null, actorName: null, entityType: 'auth', action: 'login_failed' };
		const entries = [
			entry(3, 0, { ...anon, entityLabel: 'gibtsnicht' }),
			entry(2, 10, { ...anon, entityLabel: 'gibtsnicht' }),
			entry(1, 20, { ...anon, entityLabel: 'blaetter1' })
		];
		expect(ids(groupRuns(entries))).toEqual([[3, 2], [1]]);
	});

	it('splits a run where neighbours lie further apart than the gap', () => {
		const gap = RUN_GAP_MS / 1000;
		const entries = [entry(4, 0), entry(3, gap), entry(2, gap + gap + 1), entry(1, 2 * gap + 2)];
		expect(ids(groupRuns(entries))).toEqual([
			[4, 3],
			[2, 1]
		]);
	});

	it('chains entries: the gap counts between neighbours, not from the first entry', () => {
		const entries = Array.from({ length: 6 }, (_, i) => entry(6 - i, i * 60));
		expect(ids(groupRuns(entries))).toEqual([[6, 5, 4, 3, 2, 1]]);
	});

	it('accepts a custom gap and an empty list', () => {
		expect(groupRuns([])).toEqual([]);
		expect(ids(groupRuns([entry(2, 0), entry(1, 30)], 10_000))).toEqual([[2], [1]]);
	});
});
