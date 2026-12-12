// Trash: deleted objects stay restorable for 30 days.
export const TRASH_DAYS = 30;

export const TRASH_TYPES = [
	'booking',
	'recurring',
	'category',
	'goal',
	'template',
	'tag',
	'rule'
] as const;
export type TrashType = (typeof TRASH_TYPES)[number];

export const TRASH_TYPE_LABELS: Record<TrashType, string> = {
	booking: 'Buchung',
	recurring: 'Dauerposten',
	category: 'Kategorie',
	goal: 'Sparziel',
	template: 'Vorlage',
	tag: 'Tag',
	rule: 'Kategorie-Regel'
};

/** Plural for the filter ("Buchungen 3"). */
export const TRASH_TYPE_PLURALS: Record<TrashType, string> = {
	booking: 'Buchungen',
	recurring: 'Dauerposten',
	category: 'Kategorien',
	goal: 'Sparziele',
	template: 'Vorlagen',
	tag: 'Tags',
	rule: 'Regeln'
};

/** Value of `?art=` in the URL per type. */
export const TRASH_FILTER_PARAMS: Record<TrashType, string> = {
	booking: 'buchung',
	recurring: 'dauerposten',
	category: 'kategorie',
	goal: 'sparziel',
	template: 'vorlage',
	tag: 'tag',
	rule: 'regel'
};

/** At most this many entries per "restore/delete selected". */
export const MAX_SELECTION = 200;

/** `?art=` → type; anything unknown means "all". */
export function parseTrashFilter(param: string | null | undefined): TrashType | null {
	if (!param) return null;
	const found = TRASH_TYPES.find((t) => TRASH_FILTER_PARAMS[t] === param.trim().toLowerCase());
	return found ?? null;
}

/** Query string of the trash page for a type ('' = all). */
export function trashQuery(type: TrashType | null): string {
	return type ? `art=${TRASH_FILTER_PARAMS[type]}` : '';
}

export type TrashFilterOption = {
	type: TrashType | null;
	/** Value for `?art=`, null = all. */
	param: string | null;
	label: string;
	count: number;
};

/**
 * Filter chips: "Alle" first, then only the types that occur (in the order of `TRASH_TYPES`),
 * each with its count. A chosen type stays in the list with 0 once everything is restored.
 */
export function trashFilterOptions(
	items: { entityType: string }[],
	active: TrashType | null = null
): TrashFilterOption[] {
	const counts = new Map<string, number>();
	for (const i of items) counts.set(i.entityType, (counts.get(i.entityType) ?? 0) + 1);
	const out: TrashFilterOption[] = [
		{ type: null, param: null, label: 'Alle', count: items.length }
	];
	for (const t of TRASH_TYPES) {
		const count = counts.get(t) ?? 0;
		if (count || t === active)
			out.push({ type: t, param: TRASH_FILTER_PARAMS[t], label: TRASH_TYPE_PLURALS[t], count });
	}
	return out;
}

/** Entries of one type (null = all). */
export function filterTrash<T extends { entityType: string }>(
	items: T[],
	type: TrashType | null
): T[] {
	return type ? items.filter((i) => i.entityType === type) : items;
}

/**
 * Chosen ids in the order of the list (newest deleted first – undoing in reverse order of the
 * deletes puts referenced objects back before what points to them); unknown ids are `missing`.
 */
export function orderSelection<T extends { id: string }>(
	items: T[],
	ids: string[]
): { chosen: T[]; missing: number } {
	const wanted = new Set(ids.filter(Boolean));
	const chosen = items.filter((i) => wanted.has(i.id)).slice(0, MAX_SELECTION);
	const known = new Set(items.map((i) => i.id));
	const missing = [...wanted].filter((id) => !known.has(id)).length;
	return { chosen, missing };
}

export type BatchFailure<T> = { item: T; message: string };

/**
 * Runs `attempt` for each item in order. Failures are tried again after the others as long as a
 * round brings something back – e.g. a booking whose category was still in the trash.
 * `attempt` throws an `Error` with a message for the user; anything else is rethrown by `known`.
 */
export async function inRounds<T, R>(
	items: T[],
	attempt: (item: T) => Promise<R>,
	known: (e: unknown) => string | null
): Promise<{ done: R[]; failed: BatchFailure<T>[] }> {
	const done: R[] = [];
	let open = items;
	let failed: BatchFailure<T>[] = [];
	while (open.length) {
		failed = [];
		for (const item of open) {
			try {
				done.push(await attempt(item));
			} catch (e) {
				const message = known(e);
				if (message === null) throw e;
				failed.push({ item, message });
			}
		}
		if (failed.length === open.length) break;
		open = failed.map((f) => f.item);
	}
	return { done, failed };
}

/** "Ein Eintrag" / "3 Einträge" */
export function entriesText(n: number): string {
	return n === 1 ? 'Ein Eintrag' : `${n} Einträge`;
}

/** Status after restoring several. */
export function restoredText(labels: string[]): string {
	if (labels.length === 1) return `„${labels[0]}“ ist wiederhergestellt.`;
	return `${entriesText(labels.length)} wiederhergestellt.`;
}

/** Status after deleting several for good. */
export function purgedText(n: number): string {
	return n === 1 ? 'Ein Eintrag endgültig gelöscht.' : `${n} Einträge endgültig gelöscht.`;
}

/** Whole days left before an entry is removed for good (0 = today). */
export function daysLeft(deletedAt: Date, now = new Date()): number {
	const end = deletedAt.getTime() + TRASH_DAYS * 86_400_000;
	return Math.max(0, Math.ceil((end - now.getTime()) / 86_400_000));
}

/** Whether an entry is older than the retention period. */
export function expired(deletedAt: Date, now = new Date()): boolean {
	return now.getTime() - deletedAt.getTime() >= TRASH_DAYS * 86_400_000;
}
