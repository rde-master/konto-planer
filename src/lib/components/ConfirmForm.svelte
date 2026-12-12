<script lang="ts">
	import type { Snippet } from 'svelte';
	import { enhance } from '$app/forms';
	import Button from './Button.svelte';
	import Sheet from './Sheet.svelte';

	/**
	 * A form for an irreversible action (revoke a token, replace a link): the button opens a sheet
	 * that explains the consequence, and only its red button submits. Without JavaScript the
	 * button submits directly, as before.
	 */
	let {
		action,
		label,
		title,
		text,
		confirmLabel = label,
		variant = 'destructive',
		class: className,
		children
	}: {
		action: string;
		/** Text of the button on the page. */
		label: string;
		/** Title of the sheet, a question ("Zugang widerrufen?"). */
		title: string;
		/** What happens afterwards. */
		text: string;
		/** Red button in the sheet; defaults to `label`. */
		confirmLabel?: string;
		/** `text` = small text button in a list row. */
		variant?: 'text' | 'tinted' | 'destructive';
		class?: string;
		/** Hidden fields of the form. */
		children?: Snippet;
	} = $props();

	let open = $state(false);

	function ask(e: MouseEvent) {
		e.preventDefault();
		open = true;
	}
</script>

<form
	method="POST"
	{action}
	class={className}
	use:enhance={() => {
		open = false;
		return async ({ update }) => update();
	}}
>
	{@render children?.()}
	{#if variant === 'text'}
		<button type="submit" class="kp-text-button text-[15px] text-danger" onclick={ask}>
			{label}
		</button>
	{:else}
		<Button type="submit" {variant} onclick={ask}>{label}</Button>
	{/if}
	<Sheet bind:open {title}>
		<p class="mb-6 px-4 text-center text-[15px]">{text}</p>
		<Button type="submit" variant="destructive">{confirmLabel}</Button>
	</Sheet>
</form>
