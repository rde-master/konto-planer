import { describe, expect, it } from 'vitest';
import {
	canManageItem,
	isValidCreditorId,
	validateAmount,
	validateContract,
	validatePause,
	validateRecurring,
	type RecurringInput
} from './recurring-rules';

const ctx = {
	accountIds: new Set(['acc']),
	transferSourceIds: new Set(['acc', 'savings']),
	targetAccountIds: new Set(['acc', 'savings', 'foreign']),
	categoryIds: new Set(['cat'])
};

const valid: RecurringInput = {
	accountId: 'acc',
	kind: 'expense',
	targetAccountId: '',
	name: '  Strom  ',
	counterparty: 'Stadtwerke  Musterstadt',
	iban: 'de89 3704 0044 0532 0130 00',
	mandateReference: 'MANDAT-123',
	creditorId: 'de98 zzz0 9999 9999 99',
	categoryId: 'cat',
	interval: 'monthly',
	customEvery: '',
	customUnit: '',
	startDate: '2026-01-15',
	endDate: '',
	variable: true,
	isSalary: true,
	paymentMethod: 'direct_debit',
	customerNumber: ' KD-4711 ',
	note: 'Zeile 1\r\nZeile 2  '
};

describe('isValidCreditorId', () => {
	it('checks the mod 97 check digits and ignores the business code', () => {
		expect(isValidCreditorId('DE98ZZZ09999999999')).toBe(true);
		expect(isValidCreditorId('DE98ABC09999999999')).toBe(true);
		expect(isValidCreditorId('DE97ZZZ09999999999')).toBe(false);
		expect(isValidCreditorId('DE98ZZZ')).toBe(false);
	});
});

describe('validateRecurring', () => {
	it('returns clean values', () => {
		expect(validateRecurring(valid, ctx)).toEqual({
			errors: null,
			values: {
				accountId: 'acc',
				kind: 'expense',
				targetAccountId: null,
				name: 'Strom',
				altName: null,
				counterparty: 'Stadtwerke Musterstadt',
				iban: 'DE89370400440532013000',
				mandateReference: 'MANDAT-123',
				creditorId: 'DE98ZZZ09999999999',
				categoryId: 'cat',
				interval: 'monthly',
				customEvery: null,
				customUnit: null,
				startDate: '2026-01-15',
				endDate: null,
				variable: true,
				// Salary flag only for income.
				isSalary: false,
				paymentMethod: 'direct_debit',
				customerNumber: 'KD-4711',
				note: 'Zeile 1\nZeile 2'
			}
		});
	});

	it('keeps the salary flag for income and drops the payment method', () => {
		const { values } = validateRecurring({ ...valid, kind: 'income' }, ctx);
		expect(values?.isSalary).toBe(true);
		expect(values?.paymentMethod).toBeNull();
		expect(values?.creditorId).toBeNull();
		expect(values?.mandateReference).toBeNull();
	});

	describe('transfers', () => {
		const transfer = {
			...valid,
			kind: 'transfer',
			name: 'Sparrate',
			targetAccountId: 'foreign',
			paymentMethod: 'standing_order'
		};

		it('keep the target and the category, drop payee data and salary flag', () => {
			expect(validateRecurring(transfer, ctx).values).toMatchObject({
				kind: 'transfer',
				targetAccountId: 'foreign',
				counterparty: null,
				iban: null,
				mandateReference: null,
				creditorId: null,
				categoryId: 'cat',
				isSalary: false,
				paymentMethod: 'standing_order'
			});
			expect(validateRecurring({ ...transfer, categoryId: '' }, ctx).values?.categoryId).toBeNull();
			expect(
				validateRecurring({ ...transfer, categoryId: 'gone' }, ctx).errors?.categoryId
			).toBeDefined();
		});

		it('need edit right on the source or the target account', () => {
			const rights = {
				...ctx,
				transferSourceIds: new Set(['acc', 'savings', 'foreign']),
				editableIds: new Set(['savings'])
			};
			// From a foreign account onto one the user may edit.
			expect(
				validateRecurring({ ...transfer, accountId: 'foreign', targetAccountId: 'savings' }, rights)
					.values
			).not.toBeNull();
			expect(
				validateRecurring({ ...transfer, accountId: 'savings', targetAccountId: 'foreign' }, rights)
					.values
			).not.toBeNull();
			// Neither account editable.
			expect(
				validateRecurring({ ...transfer, accountId: 'foreign', targetAccountId: 'acc' }, rights)
					.errors?.accountId
			).toContain('bearbeiten');
			// The edited transfer keeps its accounts (its creator may change it).
			expect(
				validateRecurring(
					{ ...transfer, accountId: 'foreign', targetAccountId: 'acc' },
					{ ...rights, keep: { accountId: 'foreign', targetAccountId: 'acc' } }
				).values
			).not.toBeNull();
		});

		it('may start on a savings account, which income and expenses may not', () => {
			expect(validateRecurring({ ...transfer, accountId: 'savings' }, ctx).values).not.toBeNull();
			expect(
				validateRecurring({ ...valid, accountId: 'savings' }, ctx).errors?.accountId
			).toBeDefined();
		});

		it('need a different, known target account', () => {
			expect(
				validateRecurring({ ...transfer, targetAccountId: 'acc' }, ctx).errors?.targetAccountId
			).toBe('Quell- und Zielkonto müssen verschieden sein.');
			expect(
				validateRecurring({ ...transfer, targetAccountId: 'archived' }, ctx).errors?.targetAccountId
			).toBe('Bitte ein Zielkonto wählen.');
		});

		it('allow only standing order or manual payment', () => {
			expect(
				validateRecurring({ ...transfer, paymentMethod: 'direct_debit' }, ctx).errors?.paymentMethod
			).toBeDefined();
		});

		it('ignore a target account on other kinds', () => {
			expect(validateRecurring({ ...valid, targetAccountId: 'foreign' }, ctx).values).toMatchObject(
				{ targetAccountId: null }
			);
		});
	});

	it('takes an alternative name unless it says the same as the name', () => {
		expect(
			validateRecurring({ ...valid, altName: '  Strom  Musterweg ' }, ctx).values?.altName
		).toBe('Strom Musterweg');
		expect(validateRecurring({ ...valid, altName: ' Strom ' }, ctx).values?.altName).toBeNull();
		expect(validateRecurring({ ...valid, altName: '' }, ctx).values?.altName).toBeNull();
		expect(validateRecurring({ ...valid, altName: 'x'.repeat(61) }, ctx).errors?.altName).toBe(
			'Höchstens 60 Zeichen.'
		);
	});

	it('limits note and customer number', () => {
		const { errors } = validateRecurring(
			{ ...valid, note: 'x'.repeat(2001), customerNumber: 'x'.repeat(51) },
			ctx
		);
		expect(errors?.note).toBe('Höchstens 2000 Zeichen.');
		expect(errors?.customerNumber).toBe('Höchstens 50 Zeichen.');
	});

	it('validates custom intervals', () => {
		const custom = { ...valid, interval: 'custom', customEvery: '4', customUnit: 'week' };
		expect(validateRecurring(custom, ctx).values).toMatchObject({
			customEvery: 4,
			customUnit: 'week'
		});
		expect(
			validateRecurring({ ...custom, customEvery: '0' }, ctx).errors?.customEvery
		).toBeDefined();
		expect(
			validateRecurring({ ...custom, customEvery: '1,5' }, ctx).errors?.customEvery
		).toBeDefined();
		expect(
			validateRecurring({ ...custom, customUnit: 'year' }, ctx).errors?.customUnit
		).toBeDefined();
	});

	it('checks dates; one-off items have no end', () => {
		expect(validateRecurring({ ...valid, endDate: '2025-12-31' }, ctx).errors?.endDate).toBe(
			'Das Ende liegt vor dem Start.'
		);
		expect(
			validateRecurring({ ...valid, startDate: '2026-02-30' }, ctx).errors?.startDate
		).toBeDefined();
		expect(
			validateRecurring({ ...valid, interval: 'once', endDate: '2027-01-01' }, ctx).values?.endDate
		).toBeNull();
	});

	it('rejects unknown accounts, categories and bad identifiers', () => {
		const { errors } = validateRecurring(
			{
				...valid,
				accountId: 'other',
				categoryId: 'gone',
				iban: 'DE00 1234',
				creditorId: 'DE97ZZZ09999999999',
				name: ''
			},
			ctx
		);
		expect(Object.keys(errors ?? {}).sort()).toEqual(
			['accountId', 'categoryId', 'creditorId', 'iban', 'name'].sort()
		);
		expect(validateRecurring({ ...valid, kind: 'loan' }, ctx).errors?.kind).toBeDefined();
	});
});

describe('validateAmount', () => {
	it('accepts positive German amounts', () => {
		expect(validateAmount({ amount: '1.049,90', validFrom: '2027-01-01' }).values).toEqual({
			amount: 104990,
			validFrom: '2027-01-01'
		});
		expect(validateAmount({ amount: '0', validFrom: '2027-01-01' }).errors?.amount).toBeDefined();
		expect(validateAmount({ amount: '-5', validFrom: '2027-01-01' }).errors?.amount).toBeDefined();
		expect(validateAmount({ amount: '5', validFrom: '' }).errors?.validFrom).toBeDefined();
	});
});

describe('validateContract', () => {
	const input = {
		contract: true,
		termEnd: '2027-03-31',
		noticeEvery: '3',
		noticeUnit: 'month',
		renewal: 'period',
		renewalMonths: '12',
		leadDays: '',
		cancelledOn: '',
		cancelName: ' Mobilfunk  Muster GmbH ',
		cancelStreet: 'Musterweg 1',
		cancelPostalCode: '12345',
		cancelCity: 'Musterstadt',
		cancelEmail: 'kuendigung@example.org'
	};

	it('returns clean values', () => {
		expect(validateContract(input, 'expense').values).toEqual({
			termEnd: '2027-03-31',
			noticeEvery: 3,
			noticeUnit: 'month',
			renewal: 'period',
			renewalMonths: 12,
			leadDays: null,
			cancelledOn: null,
			cancelName: 'Mobilfunk Muster GmbH',
			cancelStreet: 'Musterweg 1',
			cancelPostalCode: '12345',
			cancelCity: 'Musterstadt',
			cancelEmail: 'kuendigung@example.org'
		});
	});

	it('no contract for other kinds or when switched off', () => {
		expect(validateContract(input, 'income')).toEqual({ values: null, errors: null });
		expect(validateContract({ ...input, contract: false }, 'expense')).toEqual({
			values: null,
			errors: null
		});
	});

	it('term end is optional only for indefinite contracts', () => {
		expect(validateContract({ ...input, termEnd: '' }, 'expense').errors?.termEnd).toBeDefined();
		expect(
			validateContract({ ...input, termEnd: '', renewal: 'indefinite' }, 'expense').values
		).toMatchObject({ termEnd: null, renewalMonths: null });
	});

	it('rejects bad numbers and dates', () => {
		const { errors } = validateContract(
			{
				...input,
				noticeEvery: '-1',
				renewalMonths: '0',
				leadDays: 'viel',
				cancelledOn: '2027-02-30',
				cancelEmail: 'keine-adresse'
			},
			'expense'
		);
		expect(Object.keys(errors ?? {}).sort()).toEqual(
			['cancelEmail', 'cancelledOn', 'leadDays', 'noticeEvery', 'renewalMonths'].sort()
		);
	});
});

describe('validatePause', () => {
	it('needs a start; the end is optional but not before the start', () => {
		expect(validatePause({ pauseFrom: '2027-01-01', pauseUntil: '' }).values).toEqual({
			pauseFrom: '2027-01-01',
			pauseUntil: null
		});
		expect(validatePause({ pauseFrom: '2027-01-01', pauseUntil: '2027-01-01' }).values).toEqual({
			pauseFrom: '2027-01-01',
			pauseUntil: '2027-01-01'
		});
		expect(validatePause({ pauseFrom: '', pauseUntil: '' }).errors?.pauseFrom).toBeDefined();
		expect(
			validatePause({ pauseFrom: '2027-02-01', pauseUntil: '2027-01-31' }).errors?.pauseUntil
		).toBe('Die Pause kann nicht vor ihrem Beginn enden.');
	});
});

describe('canManageItem', () => {
	const edit = { level: 'edit' as const, archivedAt: null };
	const view = { level: 'view' as const, archivedAt: null };
	const none = { level: null, archivedAt: null };
	const archived = { level: 'edit' as const, archivedAt: '2026-11-01' };
	const transfer = { kind: 'transfer' as const, createdBy: 'other' };
	const expense = { kind: 'expense' as const, createdBy: 'me' };

	it('needs edit right on the account of income and expenses', () => {
		expect(canManageItem('me', expense, edit, null)).toBe(true);
		expect(canManageItem('me', expense, view, null)).toBe(false);
		expect(canManageItem('me', expense, archived, null)).toBe(false);
	});

	it('lets editors of either account of a transfer and its creator manage it', () => {
		expect(canManageItem('me', transfer, edit, none)).toBe(true);
		expect(canManageItem('me', transfer, none, edit)).toBe(true);
		expect(canManageItem('me', transfer, view, edit)).toBe(true);
		expect(canManageItem('me', transfer, view, view)).toBe(false);
		expect(canManageItem('me', { ...transfer, createdBy: 'me' }, none, view)).toBe(true);
	});

	it('locks a transfer while one of its accounts is archived', () => {
		expect(canManageItem('me', transfer, archived, edit)).toBe(false);
		expect(canManageItem('me', transfer, edit, archived)).toBe(false);
	});
});
