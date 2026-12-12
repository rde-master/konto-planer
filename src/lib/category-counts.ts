// Number of bookings per category on the categories page: pure helpers for the texts.

/**
 * Bookings per category: `own` counts bookings with the category itself or a split part in it,
 * `total` (main categories only) the bookings of the main category and its subcategories – each
 * booking once, even if its parts lie in several of them.
 */
export type CategoryCounts = { own: Record<string, number>; total: Record<string, number> };

export const EMPTY_COUNTS: CategoryCounts = { own: {}, total: {} };

/** "1 Buchung", "56 Buchungen", "1.234 Buchungen". */
export function bookingCount(n: number): string {
	return `${n.toLocaleString('de-DE')} ${n === 1 ? 'Buchung' : 'Buchungen'}`;
}

/** The number at the right of a row ("1.234"). */
export function countValue(n: number): string {
	return n.toLocaleString('de-DE');
}

/**
 * Second line of a main category with subcategories: "3 Unterkategorien · zusammen 120 Buchungen".
 * Empty without subcategories (the number in the row says everything then).
 */
export function mainNote(children: number, total: number): string {
	if (children === 0) return '';
	const subs = children === 1 ? '1 Unterkategorie' : `${children} Unterkategorien`;
	return `${subs} · zusammen ${bookingCount(total)}`;
}

/** Text under the list: what the numbers mean, for non-admins limited to their accounts. */
export function countsFooter(isAdmin: boolean): string {
	const scope = isAdmin ? 'auf allen Konten' : 'auf den Konten, die du siehst';
	return `Die Zahl rechts ist die Anzahl der Buchungen ${scope}. Eine aufgeteilte Buchung zählt bei jeder Kategorie ihrer Teile mit.`;
}
