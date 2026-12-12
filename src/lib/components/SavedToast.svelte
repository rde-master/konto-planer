<script lang="ts">
	/**
	 * "Erfolgreich gespeichert" in the middle of the screen after a save button (`data-save`:
	 * `Button save`, sheets confirming with "Sichern") sent its form and the save went through.
	 * Success = the page data was loaded again (forms with `use:enhance` reload it after a
	 * successful action) or the action redirected; a failed action (status ≥ 400) shows nothing.
	 */
	import { page } from '$app/state';
	import CircleCheck from '@lucide/svelte/icons/circle-check';

	/** When a save button sent its form (0: none waiting). */
	let pending = 0;
	let shown = $state(false);
	let timer: ReturnType<typeof setTimeout> | undefined;

	function onsubmit(e: SubmitEvent) {
		const button = e.submitter;
		pending = button?.hasAttribute('data-save') ? Date.now() : 0;
	}

	function show() {
		pending = 0;
		shown = true;
		clearTimeout(timer);
		timer = setTimeout(() => (shown = false), 1400);
	}

	$effect(() => {
		void page.data;
		const ok = page.status < 400;
		if (!pending) return;
		if (!ok || Date.now() - pending > 15_000) pending = 0;
		else show();
	});

	$effect(() => {
		void page.form;
		if (pending && page.status >= 400) pending = 0;
	});

	$effect(() => () => clearTimeout(timer));
</script>

<svelte:document {onsubmit} />

<div
	aria-live="polite"
	class="pointer-events-none fixed inset-0 z-[60] grid place-items-center p-8"
	data-saved-toast
>
	{#if shown}
		<p
			class="kp-saved flex flex-col items-center gap-2 rounded-3xl bg-card/95 px-8 py-6 text-[17px] font-semibold shadow-2xl backdrop-blur-xl"
		>
			<CircleCheck class="size-12 text-success" strokeWidth={2} aria-hidden="true" />
			Erfolgreich gespeichert
		</p>
	{/if}
</div>

<style>
	.kp-saved {
		animation: saved-in 0.2s ease-out;
	}
	@keyframes saved-in {
		from {
			opacity: 0;
			transform: scale(0.9);
		}
	}
</style>
