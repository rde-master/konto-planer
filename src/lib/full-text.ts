/**
 * "Ganzer Text": a tap on a cut-off text (`truncate`, `line-clamp-*`) shows it in full.
 * The rules are pure; `FullText.svelte` in the app shell reads the DOM and shows the popup.
 */

/** How a text is cut off: one line with "…" or a number of lines. */
export type Clip = 'ellipsis' | 'clamp';

/**
 * A tap inside one of these keeps doing what it does (open the link, press the button …):
 * the target shows the whole text itself. `data-full-text-off` lets a spot opt out.
 */
export const INTERACTIVE = [
	'a[href]',
	'button',
	'label',
	'summary',
	'input',
	'select',
	'textarea',
	'[contenteditable]:not([contenteditable="false"])',
	'[role="button"]',
	'[role="link"]',
	'[role="tab"]',
	'[role="switch"]',
	'[role="checkbox"]',
	'[role="option"]',
	'[role="menuitem"]',
	'[data-full-text-off]'
].join(', ');

/** How many parents above the tapped element are checked for a cut-off text. */
export const MAX_DEPTH = 4;

/** The kind of clipping from the computed style (`-webkit-line-clamp`/`line-clamp` as given). */
export function clipOf(style: { textOverflow: string; lineClamp: string }): Clip | null {
	const clamp = style.lineClamp.trim();
	if (clamp && clamp !== 'none' && clamp !== '0') return 'clamp';
	if (style.textOverflow.split(/\s+/).includes('ellipsis')) return 'ellipsis';
	return null;
}

/** Whether the text really is cut off (1 px of rounding tolerance). */
export function isTruncated(m: {
	clip: Clip;
	scrollWidth: number;
	clientWidth: number;
	scrollHeight: number;
	clientHeight: number;
}): boolean {
	return m.clip === 'clamp'
		? m.scrollHeight > m.clientHeight + 1
		: m.scrollWidth > m.clientWidth + 1;
}

/** The text for the popup: spaces collapsed per line, at most one empty line between paragraphs. */
export function cleanText(text: string): string {
	return text
		.split('\n')
		.map((line) => line.replace(/\s+/g, ' ').trim())
		.join('\n')
		.replace(/\n{3,}/g, '\n\n')
		.trim();
}
