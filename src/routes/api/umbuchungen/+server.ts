import { error, json } from '@sveltejs/kit';
import { setCountTransfers } from '#lib/server/transfer-prefs.js';
import type { RequestHandler } from './$types';

// Switch "Umbuchungen mitzählen" on the pages with evaluations: remembered per user.
export const POST: RequestHandler = async ({ locals, request }) => {
	if (!locals.user) error(401, 'Nicht angemeldet.');
	const body: unknown = await request.json().catch(() => null);
	const on = (body as { on?: unknown } | null)?.on;
	if (typeof on !== 'boolean') error(400, 'Ungültige Anfrage.');
	await setCountTransfers(locals.user.id, on);
	return json({ ok: true, on });
};
