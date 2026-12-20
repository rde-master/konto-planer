// "Dauerposten zuordnen" on a booking: the items to choose from, the likely ones first.
import { candidateFit, type CandidateFit } from './assign-candidates.js';

export type AssignOption = {
	value: string;
	label: string;
	/** Rhythm, and for transfers the accounts ("Girokonto → Sparbuch"). */
	detail: string;
	/** Current amount (positive cents), null when none is known. */
	amount: number | null;
	/** Colour of the item's (main) category. */
	color: string | null;
	/** Why the item fits the booking (`candidateFit()`), null = no hint. */
	fit: CandidateFit;
};

type ItemLike = {
	id: string;
	name: string;
	counterparty: string | null;
	aliases?: string[];
	/** All amounts over time (positive cents) and the current one. */
	amounts: number[];
	amount: number | null;
	detail: string;
	color: string | null;
};

const FIT_ORDER: Record<string, number> = { name: 0, amount: 1, none: 2 };

/**
 * The choices for a booking: items whose name appears in the booking first, then those with
 * the booking's amount, then the rest – each part by name.
 */
export function assignChoices(
	items: ItemLike[],
	booking: { amount: number; counterparty: string | null; purpose: string | null }
): AssignOption[] {
	return items
		.map((i) => ({
			value: i.id,
			label: i.name,
			detail: i.detail,
			amount: i.amount,
			color: i.color,
			fit: candidateFit(i, i.amounts, booking)
		}))
		.sort(
			(a, b) =>
				FIT_ORDER[a.fit ?? 'none'] - FIT_ORDER[b.fit ?? 'none'] ||
				a.label.localeCompare(b.label, 'de')
		);
}

/** The option chosen when the sheet opens: the first one that fits, else none. */
export function preselected(options: AssignOption[]): string | null {
	return options.find((o) => o.fit)?.value ?? null;
}

/** Options whose name or detail contains the search text (case ignored). */
export function filterChoices<T extends { label: string; detail?: string }>(
	options: T[],
	query: string
): T[] {
	const q = query.trim().toLocaleLowerCase('de');
	if (!q) return options;
	return options.filter(
		(o) =>
			o.label.toLocaleLowerCase('de').includes(q) ||
			(o.detail ?? '').toLocaleLowerCase('de').includes(q)
	);
}
