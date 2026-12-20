import type { Viewer } from './account-rules.js';
import { altNamePrefs } from './alt-names.js';
import { countTransfers } from './transfer-prefs.js';
import { reportAccounts, reportBookings, reportCategories } from './reports.js';
import {
	drillEntries,
	parseDrillFilter,
	parseDrillRange,
	type DrillResult
} from '../report-drill.js';

/**
 * The bookings behind a figure of the reports: accounts as chosen there (`konto`), period
 * `von`…`bis`, a category or a direction. Null for an invalid query.
 */
export async function drillFor(
	viewer: Viewer,
	params: URLSearchParams
): Promise<DrillResult | null> {
	const filter = parseDrillFilter(params);
	const range = parseDrillRange(params);
	if (!filter || !range) return null;
	const accounts = await reportAccounts(viewer, params.getAll('konto'));
	const transfers = await countTransfers(viewer.id);
	const [rows, categories, alt] = await Promise.all([
		reportBookings(accounts.ids, range.from, range.to, transfers),
		reportCategories(),
		altNamePrefs(viewer)
	]);
	return drillEntries(rows, categories, filter, alt.on);
}
