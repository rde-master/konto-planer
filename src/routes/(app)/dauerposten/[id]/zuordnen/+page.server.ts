import { error, fail } from '@sveltejs/kit';
import { getRecurringFor } from '#lib/server/recurring.js';
import { AssignError, assignCandidates, assignMany } from '#lib/server/recurring-assign.js';
import { parseAssignFilter } from '#lib/assign-candidates.js';
import type { Actions, PageServerLoad } from './$types';

/** The item if the viewer may assign bookings to it (edit right, not archived). */
async function assignable(user: App.Locals['user'], id: string) {
	const item = await getRecurringFor(user!, id);
	if (!item || !item.canEdit || item.archivedAt) error(404, 'Dauerposten nicht gefunden.');
	return item;
}

export const load: PageServerLoad = async ({ locals, params, url }) => {
	const item = await assignable(locals.user, params.id);
	const filter = parseAssignFilter(url.searchParams);
	return {
		item: { id: item.id, name: item.name, altName: item.altName, kind: item.kind },
		filter,
		...(await assignCandidates(locals.user!, item, filter))
	};
};

export const actions: Actions = {
	/** Assigns the ticked bookings to the item. */
	assign: async ({ request, locals, params }) => {
		await assignable(locals.user, params.id);
		const ids = (await request.formData())
			.getAll('booking')
			.filter((v): v is string => typeof v === 'string');
		try {
			const result = await assignMany(locals.user!, params.id, ids);
			if (!result.assigned)
				return fail(400, { message: 'Diese Buchungen lassen sich nicht mehr zuordnen.' });
			return { assigned: result.assigned, skipped: result.skipped };
		} catch (e) {
			if (e instanceof AssignError) return fail(400, { message: e.message });
			throw e;
		}
	}
};
