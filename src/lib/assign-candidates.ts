// "Buchungen suchen und zuordnen" on a recurring item: which bookings without an item look
// like its payments, and what a row shows.
import { rowNamesItem } from './import-match.js';
import { payeeLabel } from './payee-name.js';
import { paymentService, serviceMerchant } from './payment-service.js';

type Named = { name: string; counterparty: string | null; aliases?: string[] };
type BookingLike = { amount: number; counterparty: string | null; purpose: string | null };

/** Why a booking is suggested: it names the item, or it has one of the item's amounts. */
export type CandidateFit = 'name' | 'amount' | null;

/**
 * Whether the booking looks like a payment of the item. `amounts` are the item's amounts over
 * time (positive cents). The name counts before the amount.
 */
export function candidateFit(item: Named, amounts: number[], b: BookingLike): CandidateFit {
	if (rowNamesItem(item, b)) return 'name';
	return amounts.includes(Math.abs(b.amount)) ? 'amount' : null;
}

/**
 * Title of a booking in the list: the payee – for a purchase through PayPal the merchant with
 * the service behind it –, otherwise the purpose.
 */
export function candidateTitle(b: Pick<BookingLike, 'counterparty' | 'purpose'>): string {
	const merchant = serviceMerchant(b);
	if (merchant) return `${payeeLabel(merchant)} · ${paymentService(b.counterparty)}`;
	return b.counterparty ?? b.purpose ?? 'Buchung';
}

export const FIT_LABELS: Record<Exclude<CandidateFit, null>, string> = {
	name: 'Name passt',
	amount: 'gleicher Betrag'
};
