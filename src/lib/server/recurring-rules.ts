import { parseEuro } from '../money.js';
import { isValidIban, normalizeIban } from '../iban.js';
import {
	CUSTOM_UNITS,
	INTERVALS,
	PAYMENT_METHODS,
	RECURRING_KINDS,
	TRANSFER_PAYMENT_METHODS,
	type CustomUnit,
	type Interval,
	type PaymentMethod,
	type RecurringKind
} from '../recurring.js';
import { RENEWALS, type Contract } from '../contracts.js';
import type { FieldErrors } from './validation.js';
import { canEditAccount, type AccessLevel } from './account-rules.js';

/** An account of an item as the viewer sees it: `level` null = not visible (name only). */
export type ItemAccount = { level: AccessLevel | null; archivedAt: Date | string | null };

/**
 * May change, pause, archive, restore and delete the item (and its due items). Income and
 * expenses: edit right on their non-archived account. Transfers: edit right on the source **or**
 * the target account, or the creator – as long as neither account is archived.
 */
export function canManageItem(
	viewerId: string,
	item: { kind: RecurringKind; createdBy: string | null },
	source: ItemAccount,
	target: ItemAccount | null
): boolean {
	const editable = (a: ItemAccount) => canEditAccount(a.level, a.archivedAt !== null);
	if (item.kind !== 'transfer') return editable(source);
	if (source.archivedAt !== null || target?.archivedAt) return false;
	return editable(source) || (target !== null && editable(target)) || item.createdBy === viewerId;
}

export type RecurringInput = {
	accountId: string;
	kind: string;
	targetAccountId: string;
	name: string;
	/** Optional: forms without the field leave it out. */
	altName?: string;
	counterparty: string;
	iban: string;
	mandateReference: string;
	creditorId: string;
	categoryId: string;
	interval: string;
	customEvery: string;
	customUnit: string;
	startDate: string;
	endDate: string;
	variable: boolean;
	isSalary: boolean;
	paymentMethod: string;
	customerNumber: string;
	note: string;
};

export type RecurringValues = {
	accountId: string;
	kind: RecurringKind;
	targetAccountId: string | null;
	name: string;
	altName: string | null;
	counterparty: string | null;
	iban: string | null;
	mandateReference: string | null;
	creditorId: string | null;
	categoryId: string | null;
	interval: Interval;
	customEvery: number | null;
	customUnit: CustomUnit | null;
	startDate: string;
	endDate: string | null;
	variable: boolean;
	isSalary: boolean;
	paymentMethod: PaymentMethod | null;
	customerNumber: string | null;
	note: string | null;
};

export function isValidDate(value: string): boolean {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
	const d = new Date(`${value}T00:00:00Z`);
	return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(value);
}

/** SEPA creditor identifier, normalised (upper case, no spaces). */
export function normalizeCreditorId(raw: string): string {
	return raw.replace(/\s+/g, '').toUpperCase();
}

/**
 * Checks a SEPA creditor identifier: country, two check digits, three-character business
 * code (ignored by the check), national identifier. Check digits per ISO 7064 mod 97-10.
 */
export function isValidCreditorId(id: string): boolean {
	if (!/^[A-Z]{2}\d{2}[A-Z0-9]{3}[A-Z0-9]{1,28}$/.test(id)) return false;
	const rearranged = id.slice(7) + id.slice(0, 2) + id.slice(2, 4);
	const digits = rearranged.replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55));
	let rest = 0;
	for (const ch of digits) rest = (rest * 10 + Number(ch)) % 97;
	return rest === 1;
}

function optional(value: string, max: number, field: string, errors: FieldErrors): string | null {
	const v = value.trim().replace(/\s+/g, ' ');
	if (v.length > max) errors[field] = `Höchstens ${max} Zeichen.`;
	return v || null;
}

/** Multi-line text: trimmed, line breaks kept (normalised to \n). */
function multiline(value: string, max: number, field: string, errors: FieldErrors): string | null {
	const v = value.replace(/\r\n?/g, '\n').trim();
	if (v.length > max) errors[field] = `Höchstens ${max} Zeichen.`;
	return v || null;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type RecurringContext = {
	/** Accounts the user may add income and expenses to (giro accounts). */
	accountIds: Set<string>;
	/**
	 * Accounts a transfer may leave: those the user may edit, and – when the user may edit the
	 * target – every other active account.
	 */
	transferSourceIds?: Set<string>;
	/** Accounts that may receive a transfer (all active accounts of the app). */
	targetAccountIds?: Set<string>;
	/** Accounts the user may edit: a transfer needs one of its two accounts among them. */
	editableIds?: Set<string>;
	/** The edited transfer's accounts: unchanged they stay allowed (the creator keeps them). */
	keep?: { accountId: string; targetAccountId: string | null };
	categoryIds: Set<string>;
};

/** Validates the recurring-item form. Transfers have no payee data. */
export function validateRecurring(
	input: RecurringInput,
	ctx: RecurringContext
): { values: RecurringValues; errors: null } | { values: null; errors: FieldErrors } {
	const errors: FieldErrors = {};

	const kind = RECURRING_KINDS.find((k) => k === input.kind);
	if (!kind) errors.kind = 'Bitte Ausgabe, Einnahme oder Umbuchung wählen.';
	const transfer = kind === 'transfer';

	const sources = transfer ? (ctx.transferSourceIds ?? new Set()) : ctx.accountIds;
	if (!sources.has(input.accountId)) errors.accountId = 'Bitte ein Konto wählen.';

	let targetAccountId: string | null = null;
	if (transfer) {
		if (!(ctx.targetAccountIds ?? new Set()).has(input.targetAccountId))
			errors.targetAccountId = 'Bitte ein Zielkonto wählen.';
		else if (input.targetAccountId === input.accountId)
			errors.targetAccountId = 'Quell- und Zielkonto müssen verschieden sein.';
		else targetAccountId = input.targetAccountId;
		const editable = ctx.editableIds;
		const kept =
			ctx.keep?.accountId === input.accountId && ctx.keep.targetAccountId === targetAccountId;
		if (
			editable &&
			targetAccountId &&
			!errors.accountId &&
			!kept &&
			!editable.has(input.accountId) &&
			!editable.has(targetAccountId)
		)
			errors.accountId =
				'Du brauchst das Recht „bearbeiten“ auf dem Konto, von dem oder auf das umgebucht wird.';
	}

	const name = input.name.trim().replace(/\s+/g, ' ');
	if (!name) errors.name = 'Bitte eine Bezeichnung angeben.';
	else if (name.length > 60) errors.name = 'Höchstens 60 Zeichen.';

	// Transfers know their target account; payee data does not apply.
	const counterparty = transfer ? null : optional(input.counterparty, 70, 'counterparty', errors);
	const mandateReference =
		kind === 'expense' ? optional(input.mandateReference, 35, 'mandateReference', errors) : null;

	const iban = transfer ? '' : normalizeIban(input.iban);
	if (iban && !isValidIban(iban)) errors.iban = 'Diese IBAN ist ungültig (Prüfziffer oder Länge).';

	const creditorId = kind === 'expense' ? normalizeCreditorId(input.creditorId) : '';
	if (creditorId && !isValidCreditorId(creditorId))
		errors.creditorId = 'Diese Gläubiger-ID ist ungültig (z. B. DE98ZZZ09999999999).';

	const categoryId = input.categoryId || null;
	if (categoryId && !ctx.categoryIds.has(categoryId))
		errors.categoryId = 'Diese Kategorie gibt es nicht mehr.';

	const interval = INTERVALS.find((i) => i === input.interval);
	if (!interval) errors.interval = 'Bitte ein Intervall wählen.';

	let customEvery: number | null = null;
	let customUnit: CustomUnit | null = null;
	if (interval === 'custom') {
		const every = Number(input.customEvery);
		if (!/^\d+$/.test(input.customEvery.trim()) || every < 1 || every > 366)
			errors.customEvery = 'Bitte eine Zahl von 1 bis 366 eingeben.';
		else customEvery = every;
		customUnit = CUSTOM_UNITS.find((u) => u === input.customUnit) ?? null;
		if (!customUnit) errors.customUnit = 'Bitte Tage, Wochen oder Monate wählen.';
	}

	if (!isValidDate(input.startDate))
		errors.startDate =
			interval === 'once' ? 'Bitte ein Datum wählen.' : 'Bitte ein Startdatum wählen.';

	let endDate: string | null = null;
	if (interval !== 'once' && input.endDate) {
		if (!isValidDate(input.endDate)) errors.endDate = 'Bitte ein gültiges Datum wählen.';
		else if (input.endDate < input.startDate) errors.endDate = 'Das Ende liegt vor dem Start.';
		else endDate = input.endDate;
	}

	const customerNumber = optional(input.customerNumber, 50, 'customerNumber', errors);
	const altName = optional(input.altName ?? '', 60, 'altName', errors);
	const note = multiline(input.note, 2000, 'note', errors);

	let paymentMethod: PaymentMethod | null = null;
	if ((kind === 'expense' || transfer) && input.paymentMethod) {
		const allowed: readonly PaymentMethod[] = transfer ? TRANSFER_PAYMENT_METHODS : PAYMENT_METHODS;
		paymentMethod = allowed.find((p) => p === input.paymentMethod) ?? null;
		if (!paymentMethod) errors.paymentMethod = 'Bitte eine Zahlart wählen.';
	}

	if (Object.keys(errors).length || !kind || !interval) return { values: null, errors };
	return {
		values: {
			accountId: input.accountId,
			kind,
			targetAccountId,
			name,
			// The same text as the name would change nothing.
			altName: altName !== null && altName !== name ? altName : null,
			counterparty,
			iban: iban || null,
			mandateReference,
			creditorId: creditorId || null,
			categoryId,
			interval,
			customEvery,
			customUnit,
			startDate: input.startDate,
			endDate,
			variable: input.variable,
			isSalary: kind === 'income' && input.isSalary,
			paymentMethod,
			customerNumber,
			note
		},
		errors: null
	};
}

/** Validates an amount-history entry (amount in euro, positive). */
export function validateAmount(input: {
	amount: string;
	validFrom: string;
}):
	| { values: { amount: number; validFrom: string }; errors: null }
	| { values: null; errors: FieldErrors } {
	const errors: FieldErrors = {};
	const amount = parseEuro(input.amount);
	if (amount === null || amount <= 0)
		errors.amount = 'Bitte einen Betrag größer 0 eingeben, z. B. 49,99.';
	if (!isValidDate(input.validFrom)) errors.validFrom = 'Bitte ein Datum wählen.';
	if (Object.keys(errors).length || amount === null) return { values: null, errors };
	return { values: { amount, validFrom: input.validFrom }, errors: null };
}

/** Validates a pause: start required, end optional and not before the start. */
export function validatePause(input: {
	pauseFrom: string;
	pauseUntil: string;
}):
	| { values: { pauseFrom: string; pauseUntil: string | null }; errors: null }
	| { values: null; errors: FieldErrors } {
	const errors: FieldErrors = {};
	if (!isValidDate(input.pauseFrom)) errors.pauseFrom = 'Bitte ein Datum wählen.';
	if (input.pauseUntil) {
		if (!isValidDate(input.pauseUntil)) errors.pauseUntil = 'Bitte ein gültiges Datum wählen.';
		else if (input.pauseUntil < input.pauseFrom)
			errors.pauseUntil = 'Die Pause kann nicht vor ihrem Beginn enden.';
	}
	if (Object.keys(errors).length) return { values: null, errors };
	return {
		values: { pauseFrom: input.pauseFrom, pauseUntil: input.pauseUntil || null },
		errors: null
	};
}

export type ContractInput = {
	contract: boolean;
	termEnd: string;
	noticeEvery: string;
	noticeUnit: string;
	renewal: string;
	renewalMonths: string;
	leadDays: string;
	cancelledOn: string;
	cancelName: string;
	cancelStreet: string;
	cancelPostalCode: string;
	cancelCity: string;
	cancelEmail: string;
};

function wholeNumber(value: string, min: number, max: number): number | null {
	const v = value.trim();
	if (!/^\d+$/.test(v)) return null;
	const n = Number(v);
	return n >= min && n <= max ? n : null;
}

/**
 * Validates contract data. Only expenses can be cancellable contracts; for other kinds or a
 * switched-off toggle the result is `null` (no contract).
 */
export function validateContract(
	input: ContractInput,
	kind: string
): { values: Contract | null; errors: null } | { values: null; errors: FieldErrors } {
	if (!input.contract || kind !== 'expense') return { values: null, errors: null };
	const errors: FieldErrors = {};

	const renewal = RENEWALS.find((r) => r === input.renewal);
	if (!renewal) errors.renewal = 'Bitte eine Verlängerung wählen.';

	let termEnd: string | null = null;
	if (input.termEnd) {
		if (!isValidDate(input.termEnd)) errors.termEnd = 'Bitte ein gültiges Datum wählen.';
		else termEnd = input.termEnd;
	} else if (renewal && renewal !== 'indefinite')
		errors.termEnd = 'Bitte das Ende der Laufzeit angeben.';

	const noticeEvery = wholeNumber(input.noticeEvery, 0, 366);
	if (noticeEvery === null) errors.noticeEvery = 'Bitte eine Zahl von 0 bis 366 eingeben.';
	const noticeUnit = CUSTOM_UNITS.find((u) => u === input.noticeUnit);
	if (!noticeUnit) errors.noticeUnit = 'Bitte Tage, Wochen oder Monate wählen.';

	let renewalMonths: number | null = null;
	if (renewal === 'period') {
		renewalMonths = wholeNumber(input.renewalMonths, 1, 120);
		if (renewalMonths === null) errors.renewalMonths = 'Bitte 1 bis 120 Monate eingeben.';
	}

	let leadDays: number | null = null;
	if (input.leadDays.trim()) {
		leadDays = wholeNumber(input.leadDays, 0, 365);
		if (leadDays === null) errors.leadDays = 'Bitte 0 bis 365 Tage eingeben.';
	}

	let cancelledOn: string | null = null;
	if (input.cancelledOn) {
		if (!isValidDate(input.cancelledOn)) errors.cancelledOn = 'Bitte ein gültiges Datum wählen.';
		else cancelledOn = input.cancelledOn;
	}

	const cancelName = optional(input.cancelName, 70, 'cancelName', errors);
	const cancelStreet = optional(input.cancelStreet, 70, 'cancelStreet', errors);
	const cancelPostalCode = optional(input.cancelPostalCode, 10, 'cancelPostalCode', errors);
	const cancelCity = optional(input.cancelCity, 50, 'cancelCity', errors);
	const cancelEmail = input.cancelEmail.trim() || null;
	if (cancelEmail && (cancelEmail.length > 254 || !EMAIL.test(cancelEmail)))
		errors.cancelEmail = 'Bitte eine gültige E-Mail-Adresse eingeben.';

	if (Object.keys(errors).length || !renewal || noticeEvery === null || !noticeUnit)
		return { values: null, errors };
	return {
		values: {
			termEnd,
			noticeEvery,
			noticeUnit,
			renewal,
			renewalMonths,
			leadDays,
			cancelledOn,
			cancelName,
			cancelStreet,
			cancelPostalCode,
			cancelCity,
			cancelEmail
		},
		errors: null
	};
}
