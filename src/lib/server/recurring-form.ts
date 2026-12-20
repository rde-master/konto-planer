import { ACCOUNT_TYPE_LABELS } from '../account-types.js';
import { formString } from './validation.js';
import type { ContractInput, RecurringContext, RecurringInput } from './recurring-rules.js';
import { accountsForNewItems, transferTargets, type RecurringDetail } from './recurring.js';
import { listCategories } from './categories.js';
import { buildTree } from './category-rules.js';

type AccountType = keyof typeof ACCOUNT_TYPE_LABELS;
import type { Viewer } from './account-rules.js';

/** Reads the recurring-item form (shared by create and edit). */
export function readRecurringForm(data: FormData): RecurringInput {
	return {
		accountId: formString(data, 'accountId'),
		kind: formString(data, 'kind'),
		targetAccountId: formString(data, 'targetAccountId'),
		name: formString(data, 'name'),
		altName: formString(data, 'altName'),
		counterparty: formString(data, 'counterparty'),
		iban: formString(data, 'iban'),
		mandateReference: formString(data, 'mandateReference'),
		creditorId: formString(data, 'creditorId'),
		categoryId: formString(data, 'categoryId'),
		interval: formString(data, 'interval'),
		customEvery: formString(data, 'customEvery'),
		customUnit: formString(data, 'customUnit'),
		startDate: formString(data, 'startDate'),
		endDate: formString(data, 'endDate'),
		variable: formString(data, 'variable') === 'on',
		isSalary: formString(data, 'isSalary') === 'on',
		paymentMethod: formString(data, 'paymentMethod'),
		customerNumber: formString(data, 'customerNumber'),
		note: formString(data, 'note')
	};
}

/** Reads the contract fields of the recurring form. */
export function readContractForm(data: FormData): ContractInput {
	return {
		contract: formString(data, 'contract') === 'on',
		termEnd: formString(data, 'termEnd'),
		noticeEvery: formString(data, 'noticeEvery'),
		noticeUnit: formString(data, 'noticeUnit'),
		renewal: formString(data, 'renewal'),
		renewalMonths: formString(data, 'renewalMonths'),
		leadDays: formString(data, 'leadDays'),
		cancelledOn: formString(data, 'cancelledOn'),
		cancelName: formString(data, 'cancelName'),
		cancelStreet: formString(data, 'cancelStreet'),
		cancelPostalCode: formString(data, 'cancelPostalCode'),
		cancelCity: formString(data, 'cancelCity'),
		cancelEmail: formString(data, 'cancelEmail')
	};
}

/** Category options for the select: main categories as groups, each selectable itself. */
export function categoryGroups(
	tree: {
		id: string;
		name: string;
		color?: string | null;
		children: { id: string; name: string }[];
	}[]
) {
	return tree.map((main) => ({
		label: main.name,
		color: main.color ?? null,
		options: [
			{ value: main.id, label: `${main.name} (allgemein)` },
			...main.children.map((c) => ({ value: c.id, label: c.name }))
		]
	}));
}

/**
 * Select options and validation context for the recurring form. The current source and target
 * of an edited item stay selectable even if the user could not choose them for a new item.
 * A transfer may leave any active account when the user may edit the target (`sourceOptions`;
 * accounts the user cannot edit by name only).
 */
export async function recurringFormContext(
	viewer: Viewer,
	current?: Pick<RecurringDetail, 'account' | 'targetAccount' | 'accountId' | 'targetAccountId'>
) {
	const [accounts, targets, categories] = await Promise.all([
		accountsForNewItems(viewer),
		transferTargets(),
		listCategories()
	]);
	// Own accounts with colour and type; others (transfers) by name only.
	const own = (a: { id: string; name: string; color: string; type: AccountType }) => ({
		value: a.id,
		label: a.name,
		color: a.color as string | null,
		detail: ACCOUNT_TYPE_LABELS[a.type] as string | undefined
	});
	const accountOptions = accounts.map((a) => ({ ...own(a), giro: a.type !== 'sparbuch' }));
	if (current && !accountOptions.some((a) => a.value === current.account.id))
		accountOptions.unshift({ ...own(current.account), giro: current.account.type !== 'sparbuch' });
	const byName = (t: { id: string; name: string }) =>
		accountOptions.find((a) => a.value === t.id) ?? {
			value: t.id,
			label: t.name,
			color: null,
			detail: undefined
		};
	const targetOptions = targets.map((t) => {
		const { value, label, color, detail } = byName(t);
		return { value, label, color, detail };
	});
	const currentTarget = current?.targetAccount;
	if (currentTarget && !targetOptions.some((t) => t.value === currentTarget.id))
		targetOptions.unshift(own(currentTarget));
	// Own accounts first, then every other active one (only with something to edit at all).
	const sourceOptions = [
		...accountOptions.map(({ value, label, color, detail }) => ({ value, label, color, detail })),
		...(accounts.length
			? targets
					.filter((t) => !accountOptions.some((a) => a.value === t.id))
					.map((t) => ({ value: t.id, label: t.name, color: null, detail: undefined }))
			: [])
	];
	return {
		options: {
			accountOptions,
			sourceOptions,
			targetOptions,
			categoryGroups: categoryGroups(buildTree(categories))
		},
		ctx: {
			accountIds: new Set(accountOptions.filter((a) => a.giro).map((a) => a.value)),
			transferSourceIds: new Set(sourceOptions.map((a) => a.value)),
			targetAccountIds: new Set(targetOptions.map((t) => t.value)),
			editableIds: new Set(accounts.map((a) => a.id)),
			keep: current
				? { accountId: current.accountId, targetAccountId: current.targetAccountId }
				: undefined,
			categoryIds: new Set(categories.map((c) => c.id))
		} satisfies RecurringContext
	};
}
