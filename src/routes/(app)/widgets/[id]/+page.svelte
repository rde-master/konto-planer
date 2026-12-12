<script lang="ts">
	import { enhance } from '$app/forms';
	import Page from '#lib/components/Page.svelte';
	import Button from '#lib/components/Button.svelte';
	import ConfirmForm from '#lib/components/ConfirmForm.svelte';
	import WidgetEditor from '#lib/components/WidgetEditor.svelte';
	import ScriptBox from '#lib/components/ScriptBox.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const script = $derived(form && 'script' in form ? form.script : null);
	const status = $derived(form && 'success' in form ? form.success : null);
	const message = $derived(form && 'message' in form ? form.message : null);
</script>

<Page title={data.initial.name} back={{ path: 'widgets', label: 'Widgets' }} layout="wide">
	{#if message}
		<p
			role="alert"
			class="mb-4 rounded-[var(--radius-row)] bg-card px-4 py-3 text-[15px] text-danger"
		>
			{message}
		</p>
	{:else if status}
		<p role="status" class="mb-4 rounded-[var(--radius-row)] bg-card px-4 py-3 text-[15px]">
			{status}
		</p>
	{/if}
	{#if script}<ScriptBox {script} />{/if}

	<form
		method="POST"
		action="?/save"
		use:enhance={() =>
			async ({ update }) =>
				update({ reset: false })}
	>
		{#key data.id}
			<WidgetEditor data={data.data} initial={data.initial} />
		{/key}
		<Button type="submit" save>Sichern</Button>
	</form>

	<ConfirmForm
		action="?/renew"
		class="mt-6"
		variant="tinted"
		label="Neues Skript (neuer Zugang)"
		title="Neues Skript erzeugen?"
		text="Das bisherige Skript funktioniert danach nicht mehr – das Widget zeigt erst wieder Werte, wenn du das neue Skript in Scriptable eingefügt hast."
		confirmLabel="Neues Skript erzeugen"
	/>
	<p class="mt-1.5 px-4 text-[13px] text-label-2">
		Nötig, wenn das Skript verloren ging, und einmalig für Widgets aus 0.54, damit Farben und
		Schrift ankommen. Das alte Skript funktioniert danach nicht mehr.
	</p>
	<ConfirmForm
		action="?/revoke"
		class="mt-4"
		label="Widget widerrufen"
		title="Widget widerrufen?"
		text="„{data.initial
			.name}“ zeigt danach keine neuen Werte mehr; das Skript auf dem iPhone funktioniert nicht mehr. Das lässt sich nicht rückgängig machen."
		confirmLabel="Widerrufen"
	/>
</Page>
