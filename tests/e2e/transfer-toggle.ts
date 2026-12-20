import { expect, type Page } from '@playwright/test';

/**
 * "Umbuchungen mitzählen" for the signed-in user (off by default). Reset it at the end of a
 * spec that switches it on: the setting is remembered per user.
 */
export async function setCountTransfers(page: Page, on: boolean) {
	const res = await page.request.post('/api/umbuchungen', { data: { on } });
	expect(res.ok()).toBe(true);
}
