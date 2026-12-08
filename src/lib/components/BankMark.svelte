<script lang="ts">
	/**
	 * Mark of the reconciliation with the bank: green check = a row of the bank's export, red
	 * cross = in an imported period but not in the export, question mark = not booked by the
	 * bank yet (the next import decides).
	 */
	import Check from '@lucide/svelte/icons/check';
	import X from '@lucide/svelte/icons/x';

	let { state, size = 'md' }: { state: 'confirmed' | 'check' | 'pending'; size?: 'md' | 'lg' } =
		$props();

	const LABELS = {
		confirmed: 'von der Bank gebucht',
		check: 'nicht im Import – bitte prüfen',
		pending: 'noch nicht von der Bank gebucht'
	};
	const box = $derived(size === 'lg' ? 'size-6' : 'size-5');
	const icon = $derived(size === 'lg' ? 'size-4' : 'size-3.5');
</script>

<span
	role="img"
	aria-label={LABELS[state]}
	title={LABELS[state]}
	data-bank={state}
	class={[
		'grid shrink-0 place-items-center rounded-full leading-none font-bold',
		box,
		size === 'lg' ? 'text-[15px]' : 'text-[13px]',
		state === 'confirmed' && 'bg-success text-white',
		state === 'check' && 'bg-danger text-white',
		state === 'pending' && 'bg-provisional text-black'
	]}
>
	{#if state === 'confirmed'}
		<Check class={icon} strokeWidth={3.5} />
	{:else if state === 'check'}
		<X class={icon} strokeWidth={3.5} />
	{:else}
		?
	{/if}
</span>
