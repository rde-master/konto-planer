import {
	metricsFor,
	reportAccounts,
	reportBookings,
	reportCategories,
	reportItems
} from '#lib/server/reports.js';
import {
	compareCategories,
	comparisonPeriods,
	countsInReports,
	dayHeat,
	expensesByCategory,
	fixedCostsByMonth,
	inOutByMonth,
	monthRange,
	monthsBack,
	priceChanges,
	yearCalendar
} from '#lib/reports.js';
import {
	PayeeError,
	mergePayees,
	payeeReport,
	renamePayeeGroup,
	splitPayees
} from '#lib/server/payees.js';
import { parsePayeeSort, parsePeriod, periodPresets, sortPayees } from '#lib/payees.js';
import { formString } from '#lib/server/validation.js';
import { countTransfers } from '#lib/server/transfer-prefs.js';
import { addMonths } from '#lib/recurring.js';
import { todayBerlin } from '#lib/dates.js';
import { fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';

const VIEWS = [
	'kategorien',
	'empfaenger',
	'einaus',
	'fixkosten',
	'preise',
	'kalender',
	'vergleich',
	'kennzahlen'
] as const;
type View = (typeof VIEWS)[number];

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const YEAR = /^\d{4}$/;

export const load: PageServerLoad = async ({ locals, url }) => {
	const user = locals.user!;
	const today = todayBerlin();
	const thisMonth = today.slice(0, 7);
	const view: View = VIEWS.find((v) => v === url.searchParams.get('ansicht')) ?? 'kategorien';
	const accounts = await reportAccounts(user, url.searchParams.getAll('konto'));
	const categories = await reportCategories();
	// "Umbuchungen mitzählen": off leaves transfers between own accounts out of every figure.
	const transfers = await countTransfers(user.id);
	const base = {
		view,
		today,
		accounts: { chosen: accounts.chosen, options: accounts.options, allLabel: accounts.allLabel }
	};

	if (view === 'kategorien') {
		const asked = url.searchParams.get('zeitraum') ?? thisMonth;
		const period = MONTH.test(asked) || YEAR.test(asked) ? asked : thisMonth;
		const range = YEAR.test(period)
			? { from: `${period}-01-01`, to: `${period}-12-31` }
			: monthRange(period);
		const rows = await reportBookings(accounts.ids, range.from, range.to, transfers);
		return {
			...base,
			period,
			range,
			periods: [
				...monthsBack(thisMonth, 12).reverse(),
				thisMonth.slice(0, 4),
				String(Number(thisMonth.slice(0, 4)) - 1)
			],
			categories: expensesByCategory(rows, categories)
		};
	}
	if (view === 'empfaenger') {
		const period = parsePeriod(url.searchParams, today);
		const sort = parsePayeeSort(url.searchParams);
		return {
			...base,
			payees: {
				period,
				sort,
				presets: periodPresets(today),
				rows: sortPayees(await payeeReport(accounts.ids, period.from, period.to), sort)
			}
		};
	}
	if (view === 'einaus') {
		const months = monthsBack(thisMonth, 12);
		const rows = await reportBookings(
			accounts.ids,
			`${months[0]}-01`,
			monthRange(thisMonth).to,
			transfers
		);
		return { ...base, inOut: inOutByMonth(rows, months) };
	}
	if (view === 'fixkosten') {
		const months = [
			...monthsBack(thisMonth, 12),
			...monthsBack(addMonths(`${thisMonth}-01`, 11).slice(0, 7), 11)
		];
		const fixed = fixedCostsByMonth(await reportItems(user, accounts.ids, transfers), months);
		const now = fixed.find((m) => m.month === thisMonth)!;
		const names = new Map(categories.map((c) => [c.id, c.name]));
		return {
			...base,
			fixed: fixed.map(({ month, amount }) => ({ month, amount })),
			current: thisMonth,
			byCategory: [...now.byCategory]
				.map(([id, amount]) => ({
					id,
					name: id ? (names.get(id) ?? '–') : 'Ohne Kategorie',
					amount,
					// Tapping the category shows these items.
					items: now.items
						.filter((i) => i.categoryId === id)
						.map((i) => ({ id: i.id, name: i.name, amount: i.amount }))
						.sort((a, b) => b.amount - a.amount)
				}))
				.sort((a, b) => b.amount - a.amount)
		};
	}
	if (view === 'kennzahlen') return { ...base, metrics: await metricsFor(user, today, transfers) };
	if (view === 'vergleich') {
		const current = Number(today.slice(0, 4));
		const asked = Number(url.searchParams.get('jahr'));
		const year = Number.isInteger(asked) && asked > 1990 && asked <= current ? asked : current;
		const periods = comparisonPeriods(year, today);
		const [now, before] = await Promise.all([
			reportBookings(accounts.ids, periods.now.from, periods.now.to, transfers),
			reportBookings(accounts.ids, periods.before.from, periods.before.to, transfers)
		]);
		const sum = (rows: typeof now) => {
			let income = 0;
			let expenses = 0;
			for (const b of rows)
				if (countsInReports(b)) {
					if (b.amount > 0) income += b.amount;
					else expenses -= b.amount;
				}
			return { income, expenses };
		};
		return {
			...base,
			compareYear: year,
			currentYear: current,
			periods,
			totals: { now: sum(now), before: sum(before) },
			comparison: compareCategories(
				expensesByCategory(now, categories),
				expensesByCategory(before, categories)
			)
		};
	}
	if (view === 'preise') {
		const items = await reportItems(user, accounts.ids, transfers);
		// A transfer's amount is no price; both of its sides would show twice.
		return {
			...base,
			prices: priceChanges(
				items.filter((i) => !i.transfer),
				today
			)
		};
	}
	// Kalender
	const askedYear = Number(url.searchParams.get('jahr'));
	const year =
		Number.isInteger(askedYear) && askedYear > 1990 && askedYear < 2200
			? askedYear
			: Number(today.slice(0, 4));
	const items = await reportItems(user, accounts.ids, transfers);
	const askedMonth = url.searchParams.get('monat');
	const month =
		askedMonth && MONTH.test(askedMonth) && askedMonth.startsWith(String(year)) ? askedMonth : null;
	let heat = null;
	if (month) {
		const range = monthRange(month);
		heat = dayHeat(
			month,
			await reportBookings(accounts.ids, range.from, range.to, transfers),
			items,
			today
		);
	}
	return { ...base, year, calendar: yearCalendar(items, year), month, heat };
};

/** Runs an action of the payee report; its errors become the form's message. */
async function payeeAction<T extends object>(run: () => Promise<T>) {
	try {
		return { payee: await run() };
	} catch (e) {
		if (e instanceof PayeeError) return fail(400, { payeeError: e.message });
		throw e;
	}
}

export const actions: Actions = {
	/** "Zusammenfassen": the chosen payees count as one. */
	payeeMerge: async ({ request, locals }) => {
		const data = await request.formData();
		const ids = data.getAll('id').filter((v): v is string => typeof v === 'string');
		return payeeAction(async () => ({
			merged: await mergePayees(locals.user!, formString(data, 'name'), ids)
		}));
	},
	payeeRename: async ({ request, locals }) => {
		const data = await request.formData();
		const name = formString(data, 'name');
		return payeeAction(async () => {
			await renamePayeeGroup(locals.user!, formString(data, 'groupId'), name);
			return { renamed: name.trim() };
		});
	},
	/** One name out of a group (`key`), or the whole group dissolved. */
	payeeSplit: async ({ request, locals }) => {
		const data = await request.formData();
		const key = data.get('key');
		return payeeAction(async () => ({
			split: await splitPayees(
				locals.user!,
				formString(data, 'groupId'),
				typeof key === 'string' ? key : null
			)
		}));
	}
};
