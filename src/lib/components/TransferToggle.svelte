<script lang="ts">
	/**
	 * Switch on pages with evaluations: count transfers between own accounts as income and
	 * expense (off by default – a transfer is no expense). Remembered per user.
	 */
	import { invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import ToggleField from './ToggleField.svelte';

	let {
		on,
		show = true,
		class: klass = 'mb-6'
	}: {
		/** The user's setting (`countTransfers` of the app layout). */
		on: boolean;
		/** False hides the switch (nothing on the page it would change). */
		show?: boolean;
		class?: string;
	} = $props();

	/** Counts failed attempts: the switch is drawn anew in its saved position. */
	let attempt = $state(0);
	let failed = $state(false);

	async function set(value: boolean) {
		failed = false;
		try {
			const res = await fetch(resolve('api/umbuchungen'), {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ on: value })
			});
			if (!res.ok) throw new Error(String(res.status));
			await invalidateAll();
		} catch {
			failed = true;
			attempt++;
		}
	}
</script>

{#if show}
	<div class={['kp-span', klass]} data-transfer-toggle>
		<ul class="overflow-hidden rounded-[var(--radius-row)] bg-card">
			{#key attempt}
				<ToggleField
					label="Umbuchungen mitzählen"
					name="countTransfers"
					hint="als Ausgabe, wo sie abgehen, und als Einnahme, wo sie ankommen"
					initial={on}
					onchange={set}
				/>
			{/key}
		</ul>
		{#if failed}
			<p role="alert" class="mt-1.5 px-4 text-[13px] text-danger">
				Die Einstellung ließ sich nicht sichern.
			</p>
		{/if}
	</div>
{/if}
