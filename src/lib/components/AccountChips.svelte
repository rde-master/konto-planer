<script lang="ts">
	/**
	 * Account filter as chips that are switched on and off (instead of a drop-down). Several
	 * accounts at once (`multiple`, checkboxes) or one (radio buttons; tapping the chosen one
	 * again goes back to `allLabel`). The chip `allLabel` stands for "no choice" – what that
	 * means is up to the page (all accounts, the giro accounts …).
	 */
	import Check from '@lucide/svelte/icons/check';
	import { accountColorCss } from '#lib/colors.js';

	let {
		legend,
		name = 'konto',
		accounts,
		selected,
		multiple = true,
		allLabel,
		onchange,
		class: klass = 'mb-4'
	}: {
		/** Name of the group for screen readers and above the chips ("Konten"). */
		legend: string;
		name?: string;
		accounts: { value: string; label: string; color?: string | null }[];
		/** Chosen accounts (empty: the chip `allLabel`). */
		selected: string[];
		multiple?: boolean;
		/** Chip for "nothing chosen"; without it one account must stay chosen (`multiple` false). */
		allLabel?: string;
		onchange: (values: string[]) => void;
		class?: string;
	} = $props();

	const chosen = $derived(new Set(selected));

	function toggle(value: string) {
		if (multiple) {
			onchange(chosen.has(value) ? selected.filter((v) => v !== value) : [...selected, value]);
		} else if (!chosen.has(value)) onchange([value]);
		else if (allLabel) onchange([]);
	}

	const chip =
		'flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-[15px] select-none ' +
		'has-focus-visible:outline-3 has-focus-visible:outline-accent';
	const off = 'bg-card text-label';
	const on = 'bg-accent text-accent-contrast font-semibold';
</script>

<fieldset class={['kp-span min-w-0', klass]} data-account-chips={name}>
	<legend class="mb-1.5 px-4 text-[13px] text-label-2 uppercase">{legend}</legend>
	<div class="flex flex-wrap gap-2">
		{#if allLabel}
			<button
				type="button"
				aria-pressed={selected.length === 0}
				onclick={() => onchange([])}
				class={[chip, selected.length === 0 ? on : off]}
				data-account-chip=""
			>
				{#if selected.length === 0}<Check class="size-4" strokeWidth={2.5} />{/if}
				{allLabel}
			</button>
		{/if}
		{#each accounts as a (a.value)}
			{@const isOn = chosen.has(a.value)}
			<label class={[chip, isOn ? on : off]} data-account-chip={a.value}>
				<input
					type={multiple ? 'checkbox' : 'radio'}
					{name}
					value={a.value}
					checked={isOn}
					onclick={(e) => {
						// The page decides (and navigates); the box follows the data.
						e.preventDefault();
						toggle(a.value);
					}}
					class="sr-only"
				/>
				{#if isOn}
					<Check class="size-4" strokeWidth={2.5} />
				{:else if a.color}
					<span
						class="size-2.5 shrink-0 rounded-full"
						style:background-color={accountColorCss(a.color)}
						aria-hidden="true"
					></span>
				{/if}
				<span class="max-w-[14rem] truncate">{a.label}</span>
			</label>
		{/each}
	</div>
</fieldset>
