import { fail } from '@sveltejs/kit';
import { listCategories } from '#lib/server/categories.js';
import { buildTree } from '#lib/server/category-rules.js';
import { BookingError } from '#lib/server/bookings.js';
import {
	SHARE_DAYS,
	acceptSuggestions,
	categorizeBookings,
	uncategorizedFor,
	withSimilar
} from '#lib/server/uncategorized.js';
import { formString } from '#lib/server/validation.js';
import {
	MAX_BULK,
	bulkIds,
	matchesSuggestion,
	parseSuggestionFilter,
	suggestionOptions,
	suggestionParam
} from '#lib/uncategorized.js';
import type { Actions, PageServerLoad } from './$types';

const PAGE = 100;

export const load: PageServerLoad = async ({ locals, url, parent }) => {
	const user = locals.user!;
	const { altNames } = await parent();
	const [view, cats] = await Promise.all([uncategorizedFor(user, altNames.on), listCategories()]);
	const tree = buildTree(cats);
	const byId = new Map(cats.map((c) => [c.id, c]));
	const category = (id: string) => {
		const c = byId.get(id);
		if (!c) return null;
		const parent = c.parentId ? byId.get(c.parentId) : undefined;
		return {
			label: parent ? `${parent.name} › ${c.name}` : c.name,
			color: parent ? parent.color : c.color
		};
	};
	const filter = parseSuggestionFilter(url.searchParams.get('vorschlag'), new Set(byId.keys()));
	const matching = view.items.filter((i) => matchesSuggestion(i, filter));
	const perKey = new Map<string, number>();
	for (const i of view.items) if (i.key) perKey.set(i.key, (perKey.get(i.key) ?? 0) + 1);
	const limit = Math.min(Math.max(Number(url.searchParams.get('anzahl')) || PAGE, PAGE), 5000);
	const shown = new Set(matching.slice(0, limit).map((i) => i.id));
	const headIds = new Set(view.stats.payees.map((p) => p.firstId));
	return {
		items: matching.slice(0, limit),
		matching: matching.length,
		more: matching.length > limit,
		limit,
		stats: view.stats,
		recent: view.recent,
		shareDays: SHARE_DAYS,
		filter: suggestionParam(filter),
		options: suggestionOptions(view.items, category),
		/** Latest booking of each payee in the dashboard – tapping it opens the sheet. */
		heads: view.items.filter((i) => headIds.has(i.id)),
		/** Number of other bookings of the same payee without category, by booking. */
		similar: Object.fromEntries(
			view.items
				.filter((i) => shown.has(i.id) || headIds.has(i.id))
				.map((i) => [i.id, i.key ? (perKey.get(i.key) ?? 1) - 1 : 0])
		),
		categories: Object.fromEntries(cats.map((c) => [c.id, category(c.id)!])),
		tree: tree.map((m) => ({
			id: m.id,
			name: m.name,
			color: m.color,
			children: m.children.map((c) => ({ id: c.id, name: c.name }))
		}))
	};
};

export const actions: Actions = {
	/** One booking, and with `similar=on` the others of its payee without category. */
	assign: async ({ request, locals }) => {
		const user = locals.user!;
		const data = await request.formData();
		const bookingId = formString(data, 'bookingId');
		const categoryId = formString(data, 'categoryId');
		if (!categoryId) return fail(400, { error: 'Bitte eine Kategorie wählen.' });
		try {
			const ids =
				formString(data, 'similar') === 'on' ? await withSimilar(user, bookingId) : [bookingId];
			const count = await categorizeBookings(user, ids, categoryId);
			if (!count) return fail(400, { error: 'Diese Buchung hat schon eine Kategorie.' });
			return { done: { count, categoryId } };
		} catch (e) {
			if (e instanceof BookingError) return fail(400, { error: e.message });
			throw e;
		}
	},
	/** "Auswählen": the ticked bookings (`id`, repeated) get one category. */
	assignMany: async ({ request, locals }) => {
		const data = await request.formData();
		const ids = bulkIds(data.getAll('id'));
		const categoryId = formString(data, 'categoryId');
		if (ids === null) return fail(400, { error: `Höchstens ${MAX_BULK} Buchungen auf einmal.` });
		if (!ids.length) return fail(400, { error: 'Bitte Buchungen auswählen.' });
		if (!categoryId) return fail(400, { error: 'Bitte eine Kategorie wählen.' });
		try {
			const count = await categorizeBookings(locals.user!, ids, categoryId);
			return { done: { count, categoryId }, many: true };
		} catch (e) {
			if (e instanceof BookingError) return fail(400, { error: e.message });
			throw e;
		}
	},
	/** "Vorschlag für alle übernehmen": one suggested category, or every suggestion. */
	accept: async ({ request, locals }) => {
		const data = await request.formData();
		const categoryId = formString(data, 'categoryId') || null;
		const count = await acceptSuggestions(locals.user!, categoryId);
		return { done: { count, categoryId } };
	}
};
