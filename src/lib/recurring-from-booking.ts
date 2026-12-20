// "Dauerposten daraus machen": a booking becomes the first payment of a new recurring item.
import { formatEuroInput } from './money.js';
import { addDays } from './recurring.js';
import { payeeLabel } from './payee-name.js';
import { serviceMerchant } from './payment-service.js';

/** The other side of a transfer booked by hand or by the import (`counter_booking_id`). */
export type CounterSide = {
	id: string;
	accountId: string;
	source: string;
	recurringId: string | null;
	counterparty: string | null;
	purpose: string | null;
};

/**
 * "Dauerposten daraus machen": real payments not belonging to an item yet – also one side of a
 * transfer whose other side belongs to none either (it becomes a transfer item).
 */
export function canStartRecurring(
	b: {
		source: string;
		recurringId?: string | null;
		counterBookingId?: string | null;
		amount: number;
	},
	counter: CounterSide | null
): boolean {
	if (!b.counterBookingId) return canBecomeRecurring(b);
	return (
		(b.source === 'manual' || b.source === 'import') &&
		!b.recurringId &&
		b.amount !== 0 &&
		counter !== null &&
		counter.id === b.counterBookingId &&
		(counter.source === 'manual' || counter.source === 'import') &&
		!counter.recurringId
	);
}

/**
 * Whether the item can take the booking (`canStartRecurring()` holds): a plain payment any item
 * in its direction, one side of a transfer pair only a transfer item between the pair's accounts.
 */
export function itemTakesPair(
	item: { kind: string; accountId: string; targetAccountId: string | null },
	booking: { accountId: string },
	counter: Pick<CounterSide, 'accountId'> | null
): boolean {
	if (!counter) return true;
	if (item.kind !== 'transfer' || !item.targetAccountId) return false;
	const pair = (a: string, b: string) => [a, b].sort().join(' ');
	return pair(item.accountId, item.targetAccountId) === pair(booking.accountId, counter.accountId);
}

/** Bookings that become an item's payment without a counter booking (plain payments). */
export function canBecomeRecurring(b: {
	source: string;
	recurringId?: string | null;
	counterBookingId?: string | null;
	amount: number;
}): boolean {
	return (
		(b.source === 'manual' || b.source === 'import') &&
		!b.recurringId &&
		!b.counterBookingId &&
		b.amount !== 0
	);
}

type BookingLike = {
	accountId: string;
	bookingDate: string;
	amount: number;
	counterparty: string | null;
	purpose: string | null;
	iban: string | null;
	mandateReference: string | null;
	creditorId: string | null;
	categoryId: string | null;
};

/**
 * Form values of the new item, taken from the booking (monthly as the usual case). With the other
 * side of a transfer the item is a transfer from the paying to the receiving account.
 */
export function recurringPrefill(
	b: BookingLike,
	counter: CounterSide | null = null,
	/** Names of the accounts (a counter booking of the app is often named after one). */
	accountNames: Record<string, string> = {}
) {
	if (counter) {
		const paying = b.amount < 0;
		return {
			accountId: paying ? b.accountId : counter.accountId,
			kind: 'transfer',
			targetAccountId: paying ? counter.accountId : b.accountId,
			name: transferName(b, counter, accountNames),
			amount: formatEuroInput(Math.abs(b.amount)),
			counterparty: null,
			iban: null,
			mandateReference: null,
			creditorId: null,
			categoryId: b.categoryId,
			interval: 'monthly',
			customEvery: null,
			customUnit: null,
			startDate: b.bookingDate,
			endDate: null,
			variable: false,
			isSalary: false,
			paymentMethod: 'standing_order',
			customerNumber: null,
			note: null
		};
	}
	// Paid through PayPal: the item is the merchant's; IBAN and mandate are PayPal's and would
	// fit every other purchase, too.
	const merchant = serviceMerchant(b);
	const name = (merchant ? payeeLabel(merchant) : (b.counterparty ?? b.purpose ?? ''))
		.trim()
		.replace(/\s+/g, ' ')
		.slice(0, 60);
	return {
		accountId: b.accountId,
		kind: b.amount < 0 ? 'expense' : 'income',
		targetAccountId: null,
		name,
		amount: formatEuroInput(Math.abs(b.amount)),
		counterparty: (merchant ? payeeLabel(merchant) : b.counterparty)?.trim().slice(0, 70) || null,
		iban: merchant ? null : b.iban,
		mandateReference: merchant ? null : b.mandateReference,
		creditorId: merchant ? null : b.creditorId,
		categoryId: b.categoryId,
		interval: 'monthly',
		customEvery: null,
		customUnit: null,
		// The booking is the first payment.
		startDate: b.bookingDate,
		endDate: null,
		variable: false,
		isSalary: false,
		paymentMethod: b.mandateReference ? 'direct_debit' : null,
		customerNumber: null,
		note: null
	};
}

/**
 * Name of a transfer item: the first text of the paying, then the receiving side that is no
 * account name (the app names its counter booking after the account); else "Umbuchung auf X".
 */
function transferName(b: BookingLike, counter: CounterSide, accountNames: Record<string, string>) {
	const accounts = new Set(Object.values(accountNames).map((n) => n.trim().toLowerCase()));
	const [paying, receiving] = b.amount < 0 ? [b, counter] : [counter, b];
	const text = [paying.counterparty, paying.purpose, receiving.counterparty, receiving.purpose]
		.map((t) => t?.trim().replace(/\s+/g, ' ') ?? '')
		.find((t) => t !== '' && !accounts.has(t.toLowerCase()));
	const target = accountNames[b.amount < 0 ? counter.accountId : b.accountId];
	return (text ?? (target ? `Umbuchung auf ${target}` : 'Umbuchung')).slice(0, 60);
}

/** Days the first due date may lie from the booking for the booking to count as its payment. */
export const FIRST_PAYMENT_WINDOW = 10;

/**
 * Whether the booking is the payment of the item's first due date (then no provisional
 * booking is created for it).
 */
export function isFirstPayment(bookingDate: string, startDate: string): boolean {
	return (
		startDate >= addDays(bookingDate, -FIRST_PAYMENT_WINDOW) &&
		startDate <= addDays(bookingDate, FIRST_PAYMENT_WINDOW)
	);
}
