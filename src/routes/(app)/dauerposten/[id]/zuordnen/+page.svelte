<script lang="ts">
	import { onMount } from 'svelte';
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import SearchIcon from '@lucide/svelte/icons/search';
	import Page from '#lib/components/Page.svelte';
	import { FIT_LABELS, candidateTitle } from '#lib/assign-candidates.js';
	import { listTitle } from '#lib/recurring-list.js';
	import { formatEuro } from '#lib/money.js';
	import { formatDay } from '#lib/dates.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	type Candidate = (typeof data.suggested)[number];
	const title = $derived(listTitle(data.item, data.altNames.on));
	const total = $derived(data.suggested.length + data.others.length);

	/** Ticked bookings (ids). Assigned ones leave the list; `selected` only counts what is there. */
	let ticked = $state<string[]>([]);
	const selected = $derived.by(() => {
		const present = new Set([...data.suggested, ...data.others].map((c) => c.id));
		return ticked.filter((id) => present.has(id));
	});
	let pending = $state(false);
	/** JavaScript runs: the page knows what is ticked. */
	let ready = $state(false);
	onMount(() => {
		ready = true;
	});
	const allSuggested = $derived(
		data.suggested.length > 0 && data.suggested.every((c) => selected.includes(c.id))
	);
	function toggleSuggested() {
		const ids = data.suggested.map((c) => c.id);
		ticked = allSuggested
			? selected.filter((id) => !ids.includes(id))
			: [...new Set([...selected, ...ids])];
	}
</script>

{#snippet rows(list: Candidate[])}
	<ul class="divide-y-[0.5px] divide-separator overflow-hidden rounded-[var(--radius-row)] bg-card">
		{#each list as c (c.id)}
			<li>
				<label class="flex min-h-14 cursor-pointer items-center gap-3 px-4 py-2 active:bg-fill">
					<input
						type="checkbox"
						name="booking"
						value={c.id}
						bind:group={ticked}
						aria-label="{candidateTitle(c)} vom {formatDay(c.bookingDate)} auswählen"
						class="size-5 shrink-0 accent-[var(--kp-accent)]"
					/>
					<span class="min-w-0 flex-1">
						<span class="line-clamp-2 block text-[17px] break-words">{candidateTitle(c)}</span>
						<span class="line-clamp-2 block text-[13px] break-words text-label-2">
							{formatDay(c.bookingDate)}{c.fit ? ` · ${FIT_LABELS[c.fit]}` : ''}{c.purpose &&
							c.purpose !== candidateTitle(c)
								? ` · ${c.purpose}`
								: ''}
						</span>
					</span>
					<span class={['shrink-0 text-[17px] tabular', c.amount > 0 && 'text-income']}>
						{c.amount > 0 ? '+' : ''}{formatEuro(c.amount)}
					</span>
				</label>
			</li>
		{/each}
	</ul>
{/snippet}

<Page
	title="Buchungen zuordnen"
	back={{ path: `dauerposten/${data.item.id}`, label: title }}
	layout="narrow"
>
	{#if form && 'message' in form && form.message}
		<p
			role="alert"
			class="mb-4 rounded-[var(--radius-row)] bg-card px-4 py-3 text-[15px] text-danger"
		>
			{form.message}
		</p>
	{:else if form && 'assigned' in form}
		<p role="status" class="mb-4 rounded-[var(--radius-row)] bg-card px-4 py-3 text-[15px]">
			{form.assigned === 1
				? `Eine Buchung „${title}“ zugeordnet.`
				: `${form.assigned} Buchungen „${title}“ zugeordnet.`}
			{form.skipped
				? ` ${form.skipped} ${form.skipped === 1 ? 'ließ' : 'ließen'} sich nicht mehr zuordnen.`
				: ''}
			<a href={resolve(`dauerposten/${data.item.id}`)} class="text-accent">Zum Dauerposten</a>
		</p>
	{/if}

	<p class="mb-4 px-4 text-[15px] text-label-2">
		Buchungen, die noch zu keinem Dauerposten gehören. Hake an, was zu „{title}“ gehört – jede
		zugeordnete Buchung gilt als Zahlung der nächstgelegenen Fälligkeit.
	</p>

	<form method="GET" role="search" class="mb-6">
		<label class="flex items-center gap-2 rounded-[var(--radius-row)] bg-card px-4">
			<SearchIcon class="size-5 shrink-0 text-label-3" />
			<span class="sr-only">Buchungen suchen</span>
			<input
				type="search"
				name="q"
				value={data.text}
				placeholder="Empfänger oder Verwendungszweck"
				enterkeyhint="search"
				autocomplete="off"
				class="min-w-0 flex-1 bg-transparent py-2.5 text-[17px] outline-none placeholder:text-label-3"
			/>
		</label>
	</form>

	{#if total === 0}
		<div class="rounded-[var(--radius-card)] bg-card px-6 py-10 text-center">
			<p class="text-[17px] font-semibold">Keine Buchungen gefunden</p>
			<p class="mt-1 text-[15px] text-label-2">
				{data.text
					? 'Ändere die Suche.'
					: 'Auf dem Konto gibt es keine Buchungen ohne Dauerposten in dieser Richtung.'}
			</p>
		</div>
	{:else}
		<form
			method="POST"
			action="?/assign"
			use:enhance={() => {
				pending = true;
				return async ({ update }) => {
					await update();
					pending = false;
				};
			}}
		>
			<!-- Stays below the title bar while the list scrolls. -->
			<div
				class="sticky top-[calc(env(safe-area-inset-top)+3.75rem)] z-20 mb-4 flex items-center gap-3 rounded-[var(--radius-row)] bg-card px-4 py-2.5 shadow-md"
				role="group"
				aria-label="Auswahl"
			>
				<p class="min-w-0 flex-1 text-[15px]">
					{selected.length === 0
						? 'Nichts ausgewählt'
						: selected.length === 1
							? 'Eine Buchung ausgewählt'
							: `${selected.length} Buchungen ausgewählt`}
				</p>
				<!-- Without JavaScript the count is unknown: the server checks the selection. -->
				<button
					type="submit"
					disabled={pending || (ready && selected.length === 0)}
					class="shrink-0 rounded-full bg-accent px-4 py-1.5 text-[15px] font-semibold text-accent-contrast disabled:opacity-40"
				>
					Zuordnen
				</button>
			</div>
			{#if data.suggested.length}
				<section class="mb-8" aria-label="Passt zum Dauerposten">
					<h2 class="mb-1.5 flex px-4 text-[13px] text-label-2 uppercase">
						<span class="flex-1">Passt zum Dauerposten</span>
						<button type="button" class="text-accent normal-case" onclick={toggleSuggested}>
							{allSuggested ? 'Keine auswählen' : 'Alle auswählen'}
						</button>
					</h2>
					{@render rows(data.suggested)}
					<p class="mt-1.5 px-4 text-[13px] text-label-2">
						Der Name passt (auch der Händler bei PayPal) oder der Betrag ist einer, den der
						Dauerposten hatte.
					</p>
				</section>
			{/if}
			{#if data.others.length}
				<section class="mb-8" aria-label="Weitere Buchungen">
					<h2 class="mb-1.5 px-4 text-[13px] text-label-2 uppercase">Weitere Buchungen</h2>
					{@render rows(data.others)}
				</section>
			{/if}
			{#if data.more}
				<p class="mb-6 px-4 text-[13px] text-label-2">
					Es gibt noch mehr Buchungen. Mit der Suche findest du ältere.
				</p>
			{/if}
		</form>
	{/if}
</Page>
