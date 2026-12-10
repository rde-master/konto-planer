// Marks in the booking list: payments of recurring items and the colours of the categories.
import { paymentService, serviceMerchant } from './payment-service.js';

type Categorized = { category: { color: string | null } | null };

/**
 * Title of a booking: the alternative name of its recurring item if the user wants those
 * shown, otherwise the payee as the bank wrote it – for purchases through a payment service
 * (PayPal) the merchant –, the purpose or the category.
 */
export function bookingTitle(
	b: {
		counterparty: string | null;
		purpose: string | null;
		altName?: string | null;
		category?: { name: string } | null;
	},
	alt: boolean,
	fallback = 'Buchung'
): string {
	const own = alt ? b.altName?.trim() : '';
	return own || (serviceMerchant(b) ?? b.counterparty ?? b.purpose ?? b.category?.name ?? fallback);
}

/**
 * "über PayPal" when the title names the merchant behind a payment service instead of the
 * service itself; null otherwise.
 */
export function serviceNote(
	b: { counterparty: string | null; purpose: string | null; altName?: string | null },
	alt: boolean
): string | null {
	if (alt && b.altName?.trim()) return null;
	return serviceMerchant(b) ? `über ${paymentService(b.counterparty)}` : null;
}

/**
 * "Dauerposten" for a booking that belongs to a recurring item – with the item's name unless
 * the row shows it already as its title. Null for bookings without an item.
 */
export function recurringNote(title: string, name: string | null): string | null {
	if (name === null) return null;
	const same = title.trim().toLocaleLowerCase('de') === name.trim().toLocaleLowerCase('de');
	return same || !name.trim() ? 'Dauerposten' : `Dauerposten ${name.trim()}`;
}

/**
 * Colours of the dots at the top left of a row: the booking's category and those of its parts
 * (split booking), each colour once, at most `max`. Empty without a category.
 */
export function categoryDots(b: Categorized & { parts: Categorized[] }, max = 3): string[] {
	const colors: string[] = [];
	for (const c of [b.category, ...b.parts.map((p) => p.category)]) {
		if (!c) continue;
		const color = c.color ?? 'gray';
		if (!colors.includes(color)) colors.push(color);
	}
	return colors.slice(0, max);
}
