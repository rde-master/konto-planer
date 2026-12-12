<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLButtonAttributes } from 'svelte/elements';

	let {
		variant = 'filled',
		save = false,
		children,
		class: className,
		...rest
	}: {
		variant?: 'filled' | 'tinted' | 'plain' | 'destructive';
		/**
		 * Saves a form: on phones it stays at the bottom of the screen while the form scrolls (it
		 * must be a direct child of the form for that), and a successful save is confirmed in the
		 * middle of the screen (`SavedToast`).
		 */
		save?: boolean;
		children: Snippet;
	} & HTMLButtonAttributes = $props();
</script>

<button
	{...rest}
	data-save={save ? '' : undefined}
	class={[
		save && 'kp-save',
		'kp-button flex min-h-[50px] w-full items-center justify-center rounded-full px-5 text-[17px] font-semibold transition-[opacity,background-color,box-shadow] active:opacity-70 disabled:opacity-40',
		variant === 'filled' && 'bg-accent text-accent-contrast',
		variant === 'tinted' && 'kp-button-tinted bg-fill text-accent',
		variant === 'plain' && 'kp-button-plain text-accent',
		variant === 'destructive' && 'bg-danger text-white',
		className
	]}
>
	{@render children()}
</button>
