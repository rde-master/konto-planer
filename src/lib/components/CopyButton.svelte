<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import Copy from '@lucide/svelte/icons/copy';
	import Check from '@lucide/svelte/icons/check';

	let {
		text,
		label,
		caption,
		class: className
	}: {
		/** What goes onto the clipboard. */
		text: string;
		/** Accessible name, e.g. "IBAN kopieren". */
		label: string;
		/** Visible text next to the icon; without it the button shows only the icon. */
		caption?: string;
		class?: string;
	} = $props();

	/** Only with JavaScript and a clipboard (https or localhost): otherwise there is no button. */
	let supported = $state(false);
	let copied = $state(false);
	let timer: ReturnType<typeof setTimeout> | undefined;

	onMount(() => {
		supported = !!navigator.clipboard?.writeText;
	});
	onDestroy(() => clearTimeout(timer));

	async function copy() {
		clearTimeout(timer);
		try {
			await navigator.clipboard.writeText(text);
			copied = true;
			timer = setTimeout(() => (copied = false), 1500);
		} catch {
			copied = false;
		}
	}
</script>

{#if supported}
	<button
		type="button"
		class={[
			'kp-text-button inline-flex shrink-0 items-center gap-1.5 text-[15px] text-accent',
			!caption && !copied && 'kp-copy-icon',
			className
		]}
		aria-label={label}
		title={label}
		data-copy-button
		data-copied={copied ? '' : undefined}
		onclick={copy}
	>
		{#if copied}
			<Check class="size-4" strokeWidth={2.5} aria-hidden="true" />
			<span aria-hidden="true">Kopiert</span>
		{:else}
			<Copy class="size-4" strokeWidth={2.25} aria-hidden="true" />
			{#if caption}<span aria-hidden="true">{caption}</span>{/if}
		{/if}
	</button>
	<!-- aria-live without role="status": tests reach page messages via getByRole('status'). -->
	<span class="sr-only" aria-live="polite">{copied ? 'Kopiert' : ''}</span>
{/if}

<style>
	/* Icon only: a round button that is still large enough to hit with a finger. */
	.kp-copy-icon {
		min-width: 2rem;
		min-height: 2rem;
		justify-content: center;
		padding: 0.3rem;
	}
</style>
