import { error, json } from '@sveltejs/kit';
import { drillFor } from '#lib/server/report-drill.js';
import type { RequestHandler } from './$types';

// The bookings behind a figure of the reports (sheet on /auswertungen).
export const GET: RequestHandler = async ({ locals, url }) => {
	if (!locals.user) error(401, 'Nicht angemeldet.');
	const result = await drillFor(locals.user, url.searchParams);
	if (!result) error(400, 'Ungültige Anfrage.');
	return json(result);
};
