// Selecting and filtering the rows of the import preview (display only, the form keeps all rows).
import type { AnalyzedRow } from './import-match.js';

/** What the preview shows a row as; the filter groups rows by it. */
export type RowGroup = 'new' | 'recurring' | 'replace' | 'transfer' | 'duplicate';
export type RowFilter = RowGroup | 'all';

type GroupedRow = Pick<AnalyzedRow, 'status' | 'transfer'>;

export const ROW_GROUPS: { id: RowGroup; label: string }[] = [
	{ id: 'new', label: 'Neu' },
	{ id: 'recurring', label: 'Dauerposten' },
	{ id: 'replace', label: 'Ersetzt' },
	{ id: 'transfer', label: 'Umbuchung' },
	{ id: 'duplicate', label: 'Dublette' }
];

/**
 * The group of a row: a bank's interest credit replaces the computed one ("Ersetzt"); a new row
 * to or from an own account is a transfer. A row matched to a recurring transfer stays
 * "Dauerposten", as its status text says.
 */
export function rowGroup(row: GroupedRow): RowGroup {
	if (row.status === 'duplicate') return 'duplicate';
	if (row.status === 'recurring') return 'recurring';
	if (row.status === 'replace' || row.status === 'interest') return 'replace';
	return row.transfer ? 'transfer' : 'new';
}

/** Whether a row can be taken over (has a checkbox): everything but duplicates. */
export const selectable = (row: GroupedRow) => row.status !== 'duplicate';

/**
 * The filter choices with their counts: "Alle" first, then only the groups that occur. With
 * fewer than two groups there is nothing to filter (empty list).
 */
export function rowFilters(rows: GroupedRow[]): { id: RowFilter; label: string; count: number }[] {
	const counts = new Map<RowGroup, number>();
	for (const r of rows) {
		const g = rowGroup(r);
		counts.set(g, (counts.get(g) ?? 0) + 1);
	}
	if (counts.size < 2) return [];
	return [
		{ id: 'all', label: 'Alle', count: rows.length },
		...ROW_GROUPS.filter((g) => counts.has(g.id)).map((g) => ({
			...g,
			count: counts.get(g.id)!
		}))
	];
}

/** Whether a row is shown under the filter. */
export const shownBy = (filter: RowFilter, row: GroupedRow) =>
	filter === 'all' || rowGroup(row) === filter;
