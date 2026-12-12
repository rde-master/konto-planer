/**
 * Collapsing runs of identical protocol entries ("Konto geändert · Kreditkarte" ten times in a
 * row). Pure, so the protocol page and the tests share it.
 */

/** The fields of a protocol entry that decide whether two entries are "the same". */
export type RunEntry = {
	at: Date;
	actorId: string | null;
	actorName: string | null;
	entityType: string;
	action: string;
	entityLabel: string | null;
};

/**
 * Largest gap between two neighbouring entries of one run. A bulk change (one transaction) or a
 * few quick edits in a row stay together; the same change an hour later is a new row.
 */
export const RUN_GAP_MS = 2 * 60_000;

/** Same actor, same action on the same kind of object with the same name. */
export function sameKind(a: RunEntry, b: RunEntry): boolean {
	return (
		a.actorId === b.actorId &&
		a.actorName === b.actorName &&
		a.entityType === b.entityType &&
		a.action === b.action &&
		a.entityLabel === b.entityLabel
	);
}

/**
 * Splits the entries (in display order) into runs of consecutive entries of the same kind whose
 * neighbours lie at most `gapMs` apart. Every entry lands in exactly one run, order is kept; a run
 * of one is an ordinary row. Grouping only sees what is passed in – the protocol groups per day
 * of a loaded page, so a run never spans two days or two pages.
 */
export function groupRuns<T extends RunEntry>(entries: T[], gapMs = RUN_GAP_MS): T[][] {
	const runs: T[][] = [];
	for (const entry of entries) {
		const run = runs.at(-1);
		const previous = run?.at(-1);
		if (
			run &&
			previous &&
			sameKind(previous, entry) &&
			Math.abs(previous.at.getTime() - entry.at.getTime()) <= gapMs
		)
			run.push(entry);
		else runs.push([entry]);
	}
	return runs;
}
