// Hover on the desktop (mouse): a short tip on a symbol (`tooltip`) and a card with the details of
// a row (`hoverCard`). Both live in the top layer (popover), so the rounded, clipped lists do not
// cut them off; they never take the pointer and are hidden from screen readers (everything they
// say is on the page the row opens). Touch devices get nothing – the row opens on a tap.
import { formatEuro } from './money.js';
import type { HoverContent } from './booking-card.js';

const DESKTOP = '(hover: hover) and (pointer: fine)';
/** Pause before the card opens, so it does not flash up while the pointer passes by. */
export const CARD_DELAY_MS = 450;
const GAP = 6;
const MARGIN = 8;

function desktop(): boolean {
	return typeof matchMedia === 'function' && matchMedia(DESKTOP).matches;
}

function layer(className: string, kind: string): HTMLElement {
	const el = document.createElement('div');
	el.setAttribute('popover', 'manual');
	el.setAttribute('aria-hidden', 'true');
	el.dataset.hover = kind;
	el.className = className;
	document.body.append(el);
	return el;
}

function open(el: HTMLElement) {
	if (!el.matches(':popover-open')) el.showPopover();
}

function close(el: HTMLElement | null) {
	if (el?.matches(':popover-open')) el.hidePopover();
}

/** Places the layer at (x, y) – above `anchor` if there is no room below – inside the window. */
function place(el: HTMLElement, anchor: DOMRect, x: number, preferAbove: boolean) {
	const w = el.offsetWidth;
	const h = el.offsetHeight;
	const left = Math.min(Math.max(MARGIN, x), window.innerWidth - w - MARGIN);
	const below = anchor.bottom + GAP;
	const above = anchor.top - h - GAP;
	const fitsBelow = below + h <= window.innerHeight - MARGIN;
	const fitsAbove = above >= MARGIN;
	const top =
		(preferAbove && fitsAbove) || (!fitsBelow && fitsAbove)
			? above
			: Math.min(below, window.innerHeight - h - MARGIN);
	el.style.left = `${Math.round(left)}px`;
	el.style.top = `${Math.round(Math.max(MARGIN, top))}px`;
}

const BASE =
	'pointer-events-none fixed m-0 inset-auto overflow-visible rounded-xl bg-card text-label-1 shadow-lg ring-1 ring-separator';

let tip: HTMLElement | null = null;
let card: HTMLElement | null = null;
/** The row whose card is open or about to open. */
let cardOwner: HTMLElement | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;

function hideCard() {
	clearTimeout(timer);
	cardOwner = null;
	close(card);
}

function hideAll() {
	hideCard();
	close(tip);
}

let listening = false;
/** Scrolling or a key press ends every hover layer (the row moved away from the pointer). */
function listen() {
	if (listening) return;
	listening = true;
	window.addEventListener('scroll', hideAll, { capture: true, passive: true });
	window.addEventListener('keydown', hideAll, { capture: true });
}

/** A short tip above the element (the transfer symbol, the category dots). */
export function tooltip(node: HTMLElement, text: string) {
	let current = text;
	node.dataset.tip = current;
	const show = () => {
		if (!desktop() || !current) return;
		listen();
		hideCard();
		tip ??= layer(`${BASE} max-w-[18rem] px-2.5 py-1 text-[13px] font-medium`, 'tip');
		tip.textContent = current;
		open(tip);
		const r = node.getBoundingClientRect();
		place(tip, r, r.left + r.width / 2 - tip.offsetWidth / 2, true);
	};
	const hide = () => close(tip);
	node.addEventListener('pointerenter', show);
	node.addEventListener('pointerleave', hide);
	return {
		update(next: string) {
			current = next;
			node.dataset.tip = next;
		},
		destroy() {
			node.removeEventListener('pointerenter', show);
			node.removeEventListener('pointerleave', hide);
			hide();
		}
	};
}

function fill(el: HTMLElement, c: HoverContent) {
	el.replaceChildren();
	const head = document.createElement('div');
	head.className = 'flex items-baseline gap-3';
	const title = document.createElement('strong');
	title.className = 'min-w-0 flex-1 text-[15px] font-semibold break-words';
	title.textContent = c.title;
	head.append(title);
	if (c.amount !== null) {
		const amount = document.createElement('span');
		amount.className = `shrink-0 text-[15px] font-semibold tabular ${c.amount > 0 ? 'text-income' : ''}`;
		amount.textContent = `${c.amount > 0 ? '+' : ''}${formatEuro(c.amount)}`;
		head.append(amount);
	}
	el.append(head);
	if (c.lines.length) {
		const list = document.createElement('dl');
		list.className = 'mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[13px]';
		for (const line of c.lines) {
			const dt = document.createElement('dt');
			dt.className = 'text-label-2';
			dt.textContent = line.label;
			const dd = document.createElement('dd');
			dd.className = 'line-clamp-4 min-w-0 break-words';
			dd.textContent = line.value;
			list.append(dt, dd);
		}
		el.append(list);
	}
	if (c.hint) {
		const hint = document.createElement('p');
		hint.className = 'mt-2 border-t border-separator pt-1.5 text-[12px] font-medium text-accent';
		hint.textContent = c.hint;
		el.append(hint);
	}
}

/**
 * The card of a row: opens after a short rest of the pointer, below the row (above when there is
 * no room) next to the pointer. Not while the pointer is on an element with a tip.
 */
export function hoverCard(node: HTMLElement, content: () => HoverContent) {
	let get = content;
	let x = 0;
	const show = () => {
		if (cardOwner !== node) return;
		card ??= layer(`${BASE} w-[22rem] max-w-[calc(100vw-1rem)] p-3`, 'card');
		fill(card, get());
		open(card);
		place(card, node.getBoundingClientRect(), x - 24, false);
	};
	const enter = (e: PointerEvent) => {
		if (!desktop() || e.pointerType !== 'mouse') return;
		listen();
		x = e.clientX;
		cardOwner = node;
		clearTimeout(timer);
		timer = setTimeout(show, CARD_DELAY_MS);
	};
	const move = (e: PointerEvent) => {
		if (cardOwner !== node && !(e.target instanceof Element && e.target.closest('[data-tip]')))
			return enter(e);
		x = e.clientX;
		// On a symbol with its own tip the card steps aside.
		if (e.target instanceof Element && e.target.closest('[data-tip]')) hideCard();
	};
	const leave = () => {
		if (cardOwner === node) hideCard();
	};
	node.addEventListener('pointerenter', enter);
	node.addEventListener('pointermove', move);
	node.addEventListener('pointerleave', leave);
	node.addEventListener('pointerdown', hideAll);
	return {
		update(next: () => HoverContent) {
			get = next;
		},
		destroy() {
			node.removeEventListener('pointerenter', enter);
			node.removeEventListener('pointermove', move);
			node.removeEventListener('pointerleave', leave);
			node.removeEventListener('pointerdown', hideAll);
			if (cardOwner === node) hideCard();
		}
	};
}
