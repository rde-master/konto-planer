import { fail } from '@sveltejs/kit';
import { TrashError, listTrash, purgeTrash, restoreFromTrash } from '#lib/server/trash.js';
import { syncDues } from '#lib/server/due.js';
import { syncInterest } from '#lib/server/interest.js';
import { formString } from '#lib/server/validation.js';
import {
	filterTrash,
	inRounds,
	orderSelection,
	parseTrashFilter,
	trashFilterOptions
} from '#lib/trash.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url }) => {
	const all = await listTrash(locals.user!);
	const filter = parseTrashFilter(url.searchParams.get('art'));
	return {
		items: filterTrash(all, filter),
		total: all.length,
		filter,
		options: trashFilterOptions(all, filter),
		isAdmin: locals.user!.role === 'admin'
	};
};

type Restored = Awaited<ReturnType<typeof restoreFromTrash>>;

/** Due items of restored recurring items, interest of the accounts of restored bookings. */
async function afterRestore(entries: Restored[]) {
	const recurring = entries.filter((e) => e.entityType === 'recurring').map((e) => e.entityId);
	const accounts = [
		...new Set(
			entries.filter((e) => e.entityType === 'booking' && e.accountId).map((e) => e.accountId!)
		)
	];
	if (recurring.length) await syncDues(recurring);
	if (accounts.length) await syncInterest(accounts);
}

/** Ticked entries (`id`, several times) as listed for the user, newest deleted first. */
async function selection(request: Request, user: NonNullable<App.Locals['user']>) {
	const ids = (await request.formData())
		.getAll('id')
		.filter((v): v is string => typeof v === 'string');
	return orderSelection(await listTrash(user), ids);
}

export const actions: Actions = {
	restore: async ({ request, locals }) => {
		const id = formString(await request.formData(), 'id');
		let entry;
		try {
			entry = await restoreFromTrash(locals.user!, id);
		} catch (e) {
			if (e instanceof TrashError) return fail(400, { message: e.message });
			throw e;
		}
		await afterRestore([entry]);
		return { restored: entry.label };
	},

	restoreMany: async ({ request, locals }) => {
		const user = locals.user!;
		const { chosen, missing } = await selection(request, user);
		if (!chosen.length && !missing) return fail(400, { message: 'Nichts ausgewählt.' });
		const { done, failed } = await inRounds(
			chosen,
			(item) => restoreFromTrash(user, item.id),
			(e) => (e instanceof TrashError ? e.message : null)
		);
		await afterRestore(done);
		return {
			restoredMany: done.map((e) => e.label),
			failed: [
				...failed.map((f) => ({ label: f.item.label, message: f.message })),
				...(missing ? [{ label: null, message: 'Eintrag nicht gefunden.' }] : [])
			]
		};
	},

	purge: async ({ request, locals }) => {
		const id = formString(await request.formData(), 'id');
		try {
			await purgeTrash(locals.user!, id || undefined);
		} catch (e) {
			if (e instanceof TrashError) return fail(400, { message: e.message });
			throw e;
		}
		return { purged: true };
	},

	purgeMany: async ({ request, locals }) => {
		const { chosen } = await selection(request, locals.user!);
		if (!chosen.length) return fail(400, { message: 'Nichts ausgewählt.' });
		try {
			const count = await purgeTrash(
				locals.user!,
				chosen.map((c) => c.id)
			);
			return { purgedMany: count };
		} catch (e) {
			if (e instanceof TrashError) return fail(400, { message: e.message });
			throw e;
		}
	}
};
