import { flowFor, setFlowOptions } from '#lib/server/money-flow.js';
import { formString } from '#lib/server/validation.js';
import { BREAKDOWN_PARAMS, parseBreakdown, parseFlowOptions } from '#lib/flow-breakdown.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url }) => {
	const view: 'plan' | 'past' = url.searchParams.get('ansicht') === 'ist' ? 'past' : 'plan';
	const param = url.searchParams.get('aufteilung');
	const flow = await flowFor(locals.user!, {
		mainId: url.searchParams.get('konto'),
		months: Number(url.searchParams.get('monate')) || null,
		breakdown: (o) => parseBreakdown(param, o.breakdown)
	});
	// The account chosen by hand stays in the links; without one the salary account is shown.
	const chosenMain = flow && url.searchParams.get('konto') === flow.main.id ? flow.main.id : null;
	// The breakdown chosen in the page stays in the links; without one the stored default counts.
	const chosenBreakdown =
		flow && param === BREAKDOWN_PARAMS[flow.breakdown] ? flow.breakdown : null;
	return { view, flow, chosenMain, chosenBreakdown };
};

export const actions: Actions = {
	/** "Einstellungen": default breakdown, how many on their own, chosen payees, subcategories. */
	settings: async ({ request, locals }) => {
		const data = await request.formData();
		await setFlowOptions(
			locals.user!.id,
			parseFlowOptions({
				breakdown: formString(data, 'breakdown'),
				top: formString(data, 'top'),
				payees: data.getAll('payee'),
				subcategories: formString(data, 'subcategories') === 'on'
			})
		);
		return { saved: true };
	}
};
