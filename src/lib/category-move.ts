// Moving everything of one category into another ("Buchungen umziehen"): pure helpers shared by
// the categories page and the server.

/** What points to a category; the counts shown before moving. */
export type CategoryUsage = {
	bookings: number;
	parts: number;
	items: number;
	rules: number;
	payees: number;
	templates: number;
	budgets: number;
};

export const EMPTY_USAGE: CategoryUsage = {
	bookings: 0,
	parts: 0,
	items: 0,
	rules: 0,
	payees: 0,
	templates: 0,
	budgets: 0
};

/** Value of the target select for "create a new category". */
export const NEW_TARGET = 'neu';

const WORDS: Record<keyof CategoryUsage, [string, string]> = {
	bookings: ['Buchung', 'Buchungen'],
	parts: ['Buchungsteil', 'Buchungsteile'],
	items: ['Dauerposten', 'Dauerposten'],
	rules: ['Regel', 'Regeln'],
	payees: ['gemerkter Empfänger', 'gemerkte Empfänger'],
	templates: ['Vorlage', 'Vorlagen'],
	budgets: ['Budget', 'Budgets']
};

/** "12 Buchungen, 1 Dauerposten und 2 Regeln"; empty string when nothing is assigned. */
export function usageText(usage: CategoryUsage): string {
	const parts = (Object.keys(WORDS) as (keyof CategoryUsage)[])
		.filter((k) => usage[k] > 0)
		.map((k) => `${usage[k]} ${WORDS[k][usage[k] === 1 ? 0 : 1]}`);
	if (parts.length <= 1) return parts.join('');
	return `${parts.slice(0, -1).join(', ')} und ${parts[parts.length - 1]}`;
}

export function isUnused(usage: CategoryUsage): boolean {
	return Object.values(usage).every((n) => n === 0);
}

type Scoped = { id: string; accountId: string | null; ownerId: string | null };

/**
 * Budgets of the source move unless the target already has one for the same account
 * (or owner, for "all accounts"); those stay with the source.
 */
export function budgetPlan(source: Scoped[], target: Scoped[]): { move: string[]; keep: string[] } {
	const scope = (b: Scoped) => `${b.accountId ?? ''}|${b.ownerId ?? ''}`;
	const taken = new Set(target.map(scope));
	const move: string[] = [];
	const keep: string[] = [];
	for (const b of source) (taken.has(scope(b)) ? keep : move).push(b.id);
	return { move, keep };
}

type TreeNode = { id: string; name: string; children: { id: string; name: string }[] };

/** Options of the target select: "Neue Kategorie …", then every other category ("Wohnen › Miete"). */
export function moveTargets(
	tree: TreeNode[],
	sourceId: string
): { value: string; label: string }[] {
	const options = [{ value: NEW_TARGET, label: 'Neue Kategorie …' }];
	for (const main of tree) {
		if (main.id !== sourceId) options.push({ value: main.id, label: main.name });
		for (const sub of main.children)
			if (sub.id !== sourceId) options.push({ value: sub.id, label: `${main.name} › ${sub.name}` });
	}
	return options;
}

/** The result line after moving. */
export function moveResultText(r: {
	source: string;
	target: string;
	usage: CategoryUsage;
	keptBudgets: number;
	deleted: boolean;
}): string {
	const moved = usageText(r.usage);
	let text = moved
		? `${moved} von „${r.source}“ nach „${r.target}“ umgezogen.`
		: `In „${r.source}“ war nichts zum Umziehen.`;
	if (r.keptBudgets > 0)
		text += ` ${r.keptBudgets === 1 ? 'Ein Budget wurde' : `${r.keptBudgets} Budgets wurden`} nicht übernommen, weil „${r.target}“ dort schon eins hat.`;
	if (r.deleted) text += ` „${r.source}“ wurde gelöscht.`;
	return text;
}
