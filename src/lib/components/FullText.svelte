<script lang="ts">
	/**
	 * "Ganzer Text": a tap on a cut-off text (`truncate`, `line-clamp-*`) that is not part of a
	 * link, button or form field shows the whole text in a small card in the middle. Works on
	 * every page through the app shell; the rules are in `#lib/full-text.js`.
	 */
	import { INTERACTIVE, MAX_DEPTH, cleanText, clipOf, isTruncated } from '#lib/full-text.js';

	let dialog: HTMLDialogElement | undefined = $state();
	let text = $state('');
	let open = $state(false);
	/** The element that shows the pointer hint (desktop). */
	let hinted: HTMLElement | null = null;

	/** The cut-off text the tap or pointer is on, unless it belongs to something that acts. */
	function truncatedAt(target: EventTarget | null): HTMLElement | null {
		if (!(target instanceof Element)) return null;
		if (target.closest(INTERACTIVE) || (dialog && dialog.contains(target))) return null;
		let el: Element | null = target;
		for (let depth = 0; el && depth <= MAX_DEPTH; depth++, el = el.parentElement) {
			if (!(el instanceof HTMLElement)) continue;
			const style = getComputedStyle(el);
			const clip = clipOf({
				textOverflow: style.textOverflow,
				lineClamp:
					style.getPropertyValue('-webkit-line-clamp') || style.getPropertyValue('line-clamp')
			});
			if (!clip) continue;
			const truncated = isTruncated({
				clip,
				scrollWidth: el.scrollWidth,
				clientWidth: el.clientWidth,
				scrollHeight: el.scrollHeight,
				clientHeight: el.clientHeight
			});
			return truncated ? el : null;
		}
		return null;
	}

	function onclick(e: MouseEvent) {
		if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)
			return;
		// Selecting text must keep working.
		const selection = window.getSelection();
		if (selection && !selection.isCollapsed && selection.toString().trim()) return;
		const el = truncatedAt(e.target);
		if (!el) return;
		const full = cleanText(el.innerText || el.textContent || '');
		if (!full) return;
		text = full;
		open = true;
	}

	function onmouseover(e: MouseEvent) {
		const el = truncatedAt(e.target);
		if (el === hinted) return;
		hinted?.removeAttribute('data-full-text-hint');
		hinted = el;
		el?.setAttribute('data-full-text-hint', '');
	}

	$effect(() => {
		if (!dialog) return;
		if (open && !dialog.open) dialog.showModal();
		if (!open && dialog.open) dialog.close();
	});
</script>

<svelte:document {onclick} {onmouseover} />

<dialog
	bind:this={dialog}
	aria-label="Ganzer Text"
	data-full-text
	onclose={() => (open = false)}
	onclick={(e) => {
		// A tap beside the card closes it.
		if (e.target === dialog) open = false;
	}}
	class="kp-full-text m-auto w-[calc(100%-2.5rem)] max-w-sm bg-transparent p-0 text-label backdrop:bg-black/25"
>
	{#if open}
		<div class="overflow-hidden rounded-[1.25rem] bg-card shadow-2xl">
			<p
				class="max-h-[60dvh] overflow-y-auto px-5 pt-5 pb-4 text-[17px] leading-snug break-words whitespace-pre-line select-text"
			>
				{text}
			</p>
			<button
				type="button"
				class="block w-full border-t-[0.5px] border-separator py-3 text-[17px] font-semibold text-accent active:bg-fill"
				onclick={() => (open = false)}
			>
				Fertig
			</button>
		</div>
	{/if}
</dialog>

<style>
	.kp-full-text[open] {
		animation: full-text-in 0.2s ease-out;
	}
	@keyframes full-text-in {
		from {
			opacity: 0;
			transform: scale(0.94);
		}
	}
</style>
