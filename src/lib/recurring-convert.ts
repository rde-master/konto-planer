// Turning an expense or income into a transfer and back: what happens to the bookings of each
// due item. Provisional bookings follow the item; real ones (import, by hand) are never changed –
// a real booking on an account the item no longer touches is only released from it.

export type ConvertBooking = {
	id: string;
	accountId: string;
	/** `provisional` = booked by the app for the due date; anything else is real. */
	source: string;
	/** Signed cents: a real booking only counts on its side in the item's direction. */
	amount?: number;
};

/**
 * Whether a real booking may be a payment of the item on its account: on the paying account a
 * debit, on the receiving account of a transfer a credit – never a debit there (and an income is
 * paid in). 0 = the item does not touch the account.
 */
export function onItemSide(
	b: { accountId: string; amount: number },
	item: { kind: string; accountId: string; targetAccountId: string | null }
): boolean {
	const side =
		item.kind === 'transfer'
			? b.accountId === item.accountId
				? -1
				: b.accountId === item.targetAccountId
					? 1
					: 0
			: b.accountId === item.accountId
				? item.kind === 'income'
					? 1
					: -1
				: 0;
	return side !== 0 && Math.sign(b.amount) === side;
}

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
	target: string | null,
	/** The new item is an income (its account receives); else the source account pays. */
	income = false
): ConvertPlan {
	const own = [row.bookingId, row.targetBookingId]
		.map((id) => bookings.find((b) => b.id === id))
		.filter((b): b is ConvertBooking => b !== undefined);
	const real = (b: ConvertBooking) => b.source !== 'provisional';
	const kind = target !== null ? 'transfer' : income ? 'income' : 'expense';
	const item = { kind, accountId: source, targetAccountId: target };
	// A real booking in the wrong direction (a debit on the receiving account) is no side.
	const fits = (b: ConvertBooking) =>
		!real(b) || b.amount === undefined || onItemSide({ ...b, amount: b.amount }, item);
	// A side on the right account – a real booking before a provisional one.
	const on = (accountId: string | null, except?: ConvertBooking) =>
		accountId === null
			? undefined
			: (own.find((b) => b !== except && b.accountId === accountId && real(b) && fits(b)) ??
				own.find((b) => b !== except && b.accountId === accountId && !real(b)));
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
