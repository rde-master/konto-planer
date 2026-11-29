// Payment services (PayPal): they debit under their own name, IBAN and mandate for whatever
// was bought through them. The merchant – the payee the user thinks of – only stands in the
// purpose, or behind a star on card statements ("PAYPAL *NETFLIX").
type Row = { counterparty: string | null; purpose?: string | null };

const SERVICES = [{ name: 'PayPal', test: /paypal/i }];

/** Name of the payment service the payee is ("PayPal"); null for any other payee. */
export function paymentService(counterparty: string | null | undefined): string | null {
	if (!counterparty) return null;
	return SERVICES.find((s) => s.test.test(counterparty))?.name ?? null;
}

/** What banks append to the purpose in one field (reference, mandate, …). */
const REFERENCE = /\s+(?:EREF|MREF|CRED|SVWZ|ABWA|ABWE|IBAN|BIC|KREF)\s*[:+].*$/i;

function clean(raw: string): string | null {
	const text = raw.replace(REFERENCE, '').replace(/\s+/g, ' ').trim();
	// Nothing left, or only digits and punctuation: no merchant.
	return /\p{L}/u.test(text) ? text : null;
}

/**
 * The merchant a payment service debited for; null if the payee is no payment service or the
 * merchant cannot be read. PayPal writes "PP.1234.PP . SPOTIFY, Ihr Einkauf bei SPOTIFY"; banks
 * cut long purposes, so the name before the comma counts when the one at the end is cut short.
 */
export function serviceMerchant(r: Row): string | null {
	if (!paymentService(r.counterparty)) return null;
	const star = r.counterparty!.match(/paypal\s*\*\s*(.+)$/i);
	if (star) return clean(star[1]);
	const purpose = (r.purpose ?? '').replace(/\s+/g, ' ');
	const bought = purpose.match(/^(.*?),?\s*Ihr Einkauf bei\s*(.*)$/i);
	if (!bought) return null;
	const tail = clean(bought[2]);
	// Before the comma, after the last " . " (or slash) that ends PayPal's own reference.
	const head = clean(bought[1].split(/\s\.\s|\/\.?\s*/).at(-1) ?? '');
	if (head && (!tail || head.toLowerCase().startsWith(tail.toLowerCase()))) return head;
	return tail ?? head;
}

/** The payee bookings are told apart by: the merchant behind a payment service, else the payee. */
export function effectivePayee(r: Row): string | null {
	return serviceMerchant(r) ?? r.counterparty;
}
