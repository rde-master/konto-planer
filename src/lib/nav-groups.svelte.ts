// Which menu groups ("Planen") are unfolded – shared by the sidebar and "Mehr", remembered in
// the browser. Read only in the browser; the server renders every group folded (or unfolded,
// when one of its pages is open).

const KEY = 'kp-nav-open';

let open = $state<Record<string, boolean>>({});
let loaded = false;
// Hydration keeps what the server rendered (all folded), so the remembered state only
// counts once the app is mounted.
let ready = $state(false);

/** Called once by the `(app)` shell after mounting. */
export function navGroupsReady(): void {
	load();
	ready = true;
}

function load() {
	if (loaded || typeof localStorage === 'undefined') return;
	loaded = true;
	try {
		const stored: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
		if (stored && typeof stored === 'object') open = { ...(stored as Record<string, boolean>) };
	} catch {
		// A broken entry only means: everything folded.
	}
}

/** Whether the group is unfolded. */
export function groupOpen(id: string): boolean {
	return ready && (open[id] ?? false);
}

/** Folds or unfolds the group and remembers it. */
export function setGroupOpen(id: string, value: boolean): void {
	load();
	if ((open[id] ?? false) === value) return;
	open[id] = value;
	try {
		localStorage.setItem(KEY, JSON.stringify(open));
	} catch {
		// Private mode: the choice lasts until the page is reloaded.
	}
}
