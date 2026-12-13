// The bookings of a transfer item side by side: each due date (or each pair of bookings linked
// as counter bookings) is one row with the paying side ("Ausgang") and the receiving side
// ("Eingang"). A side without its partner stands alone – that is what the page shows as missing.

export type PairBooking = {
	id: string;
	bookingDate: string;
	accountId: string;
	counterBookingId: string | null;
};

export type PairDue = { id: string; bookingId: string | null; targetBookingId: string | null };

export type TransferPair<B> = {
	/** Stable key: the due item, else the booking(s). */
	key: string;
	out: B | null;
	in: B | null;
	/** Later day of both sides (sort key). */
	date: string;
};

/**
 * Pairs the bookings of a transfer from `sourceId` to its target account: by due item first,
 * then by counter booking; everything else alone, on its side. Newest first.
 */
export function transferPairs<B extends PairBooking>(
	bookings: B[],
	dues: PairDue[],
	sourceId: string
): TransferPair<B>[] {
	const byId = new Map(bookings.map((b) => [b.id, b]));
	const used = new Set<string>();
	const pairs: TransferPair<B>[] = [];
	const add = (key: string, a: B | undefined, b: B | undefined) => {
		const sides = [a, b].filter((x): x is B => x !== undefined && !used.has(x.id));
		if (!sides.length) return;
		for (const s of sides) used.add(s.id);
		const out = sides.find((s) => s.accountId === sourceId) ?? null;
		const into = sides.find((s) => s !== out) ?? null;
		pairs.push({
			key,
			out,
			in: into,
			date: sides
				.map((s) => s.bookingDate)
				.sort()
				.at(-1)!
		});
	};
	for (const d of dues)
		add(
			d.id,
			d.bookingId ? byId.get(d.bookingId) : undefined,
			d.targetBookingId ? byId.get(d.targetBookingId) : undefined
		);
	for (const b of bookings) {
		if (used.has(b.id)) continue;
		const counter = b.counterBookingId ? byId.get(b.counterBookingId) : undefined;
		// Two bookings on the same account are no pair.
		add(b.id, b, counter && counter.accountId !== b.accountId ? counter : undefined);
	}
	return pairs.sort((a, b) => b.date.localeCompare(a.date) || a.key.localeCompare(b.key));
}
