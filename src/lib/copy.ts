// What the copy buttons put on the clipboard: values as banking apps accept them when pasted.
import { normalizeIban } from './iban.js';

/** "DE89 3704 …" → "DE89370400440532013000": without spaces, upper case. */
export function ibanForCopy(iban: string): string {
	return normalizeIban(iban);
}

/** 123456 → "1234,56": German decimal comma, no thousands separator, no sign, no "€". */
export function amountForCopy(cents: number): string {
	const abs = Math.abs(Math.round(cents));
	return `${Math.floor(abs / 100)},${String(abs % 100).padStart(2, '0')}`;
}
