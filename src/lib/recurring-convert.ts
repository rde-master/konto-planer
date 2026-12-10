// Turning an expense or income into a transfer and back: what happens to the bookings of each
// due item. Provisional bookings follow the item; real ones (import, by hand) are never changed –
// a real booking on an account the item no longer touches is only released from it.

export type ConvertBooking = {
	id: string;
	accountId: string;
	/** `provisional` = booked by the app for the due date; anything else is real. */
	source: string;
};

export type ConvertRow = {
	status: 'provisional' | 'skipped' | 'booked';
	bookingId: string | null;
	targetBookingId: string | null;
};

export type ConvertPlan = {
	bookingId: string | null;
	targetBookingId: string | null;
	/** Provisional bookings to delete. */
	remove: string[];
	/** Real bookings that no longer belong to the item (their link to it is cleared). */
	release: string[];
	/** A provisional due item misses its booking on the paying / receiving side. */
	createSource: boolean;
	createTarget: boolean;
};

/**
 * Bookings of one due item after the conversion. `source` is the item's account (for a transfer
 * the paying one), `target` the receiving account of a transfer, null otherwise.
 */
export function planConversion(
	row: ConvertRow,
	bookings: ConvertBooking[],
	source: string,
	target: string | null
): ConvertPlan {
	const own = [row.bookingId, row.targetBookingId]
		.map((id) => bookings.find((b) => b.id === id))
		.filter((b): b is ConvertBooking => b !== undefined);
	const real = (b: ConvertBooking) => b.source !== 'provisional';
	// A side on the right account – a real booking before a provisional one.
	const on = (accountId: string | null, except?: ConvertBooking) =>
		accountId === null
			? undefined
			: (own.find((b) => b !== except && b.accountId === accountId && real(b)) ??
				own.find((b) => b !== except && b.accountId === accountId));
	let paying = on(source);
	const receiving = on(target, paying);
	// The provisional booking of the old source moves to the new account (the sync does that).
	if (!paying) {
		const old = own.find((b) => b.id === row.bookingId);
		if (old && !real(old) && old !== receiving) paying = old;
	}
	const kept = new Set([paying, receiving].filter((b) => b !== undefined));
	const rest = own.filter((b) => !kept.has(b));
	const provisional = row.status === 'provisional';
	return {
		bookingId: paying?.id ?? null,
		targetBookingId: receiving?.id ?? null,
		remove: rest.filter((b) => !real(b)).map((b) => b.id),
		release: rest.filter(real).map((b) => b.id),
		createSource: provisional && !paying,
		createTarget: provisional && target !== null && !receiving
	};
}
