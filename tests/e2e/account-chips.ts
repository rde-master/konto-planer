import type { Page } from '@playwright/test';

/** The chip of an account in a filter (`AccountChips.svelte`), by its exact name. */
export function accountChip(page: Page, name: string, group = 'konto') {
	return page
		.locator(`[data-account-chips="${group}"] [data-account-chip]`)
		.filter({ hasText: new RegExp(`^\\s*${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`) });
}
