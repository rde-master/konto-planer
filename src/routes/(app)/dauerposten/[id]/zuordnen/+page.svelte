<script lang="ts">
	import { onMount } from 'svelte';
	import { SvelteURLSearchParams } from 'svelte/reactivity';
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import SearchIcon from '@lucide/svelte/icons/search';
	import Page from '#lib/components/Page.svelte';
	import AccountChips from '#lib/components/AccountChips.svelte';
	import {
		ASSIGN_SHOW,
		ASSIGN_SORT,
		FIT_LABELS,
		arrangeCandidates,
		assignQuery,
		candidateTitle,
		isAssignFiltered,
		parseAssignFilter,
		selectionSum,
		type AssignFilter
	} from '#lib/assign-candidates.js';
	import { listTitle } from '#lib/recurring-list.js';
	import { gotoReplace } from '#lib/back.svelte.js';
	import { formatEuro } from '#lib/money.js';
	import { formatDay } from '#lib/dates.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	type Candidate = (typeof data.candidates)[number];
	const title = $derived(listTitle(data.item, data.altNames.on));
	const view = $derived(arrangeCandidates(data.candidates, data.filter));
	/** What the page shows, in its order. */
	const shown = $derived(view.all ?? [...view.suggested, ...view.others]);
	const several = $derived(data.sides.length > 1);

	/** Address of the page with a changed filter. */
	function href(change: Partial<AssignFilter>) {
		const query = assignQuery({ ...data.filter, ...change });
		return resolve(`dauerposten/${data.item.id}/zuordnen${query}`);
	}

	/** Ticked bookings (ids). Assigned ones leave the list; `selected` only counts what is there. */
	let ticked = $state<string[]>([]);
	const selected = $derived.by(() => {
		const present = new Set(data.candidates.map((c) => c.id));
		return ticked.filter((id) => present.has(id));
	});
	const sum = $derived(selectionSum(data.candidates, selected));
	let pending = $state(false);
	/** JavaScript runs: the page knows what is ticked and applies filters at once. */
	let ready = $state(false);
	onMount(() => {
		ready = true;
	});

	function allTicked(list: Candidate[]) {
		return list.length > 0 && list.every((c) => selected.includes(c.id));
	}
	function toggle(list: Candidate[]) {
		const ids = list.map((c) => c.id);
		ticked = allTicked(list)
			? selected.filter((id) => !ids.includes(id))
			: [...new Set([...selected, ...ids])];
	}

	let filterForm = $state<HTMLFormElement>();
	let timer: ReturnType<typeof setTimeout> | undefined;
	/** Applies the filter form without reloading the page or losing the place. */
	function apply() {
		clearTimeout(timer);
		if (!filterForm) return;
		const params = new SvelteURLSearchParams();
		for (const [key, value] of new FormData(filterForm))
			if (typeof value === 'string') params.set(key, value);
		const next = parseAssignFilter(params);
		const query = assignQuery(next);
		if (query === assignQuery(data.filter)) return;
		void gotoReplace(resolve(`dauerposten/${data.item.id}/zuordnen${query}`), { reset: false });
	}
	/** Typing searches after a short pause. */
	function typed() {
		clearTimeout(timer);
		timer = setTimeout(apply, 400);
	}
</script>

{#snippet rows(list: Candidate[])}
	<ul class="divide-y-[0.5px] divide-separator overflow-hidden rounded-[var(--radius-row)] bg-card">
		{#each list as c (c.id)}
			<li data-candidate={c.fit ?? 'none'}>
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
						<span class="flex flex-wrap items-center gap-x-1.5 text-[13px] text-label-2">
							<span>{formatDay(c.bookingDate)}</span>
							{#if several}
								<span aria-hidden="true">·</span>
								<span>{c.accountName}</span>
							{/if}
							{#if c.fit}
								<span
									class="rounded-full bg-accent/15 px-1.5 text-[12px] font-medium text-accent"
									data-fit={c.fit}
								>
									{FIT_LABELS[c.fit]}
								</span>
							{/if}
						</span>
						{#if c.purpose && c.purpose !== candidateTitle(c)}
							<span class="line-clamp-2 block text-[13px] break-words text-label-2">
								{c.purpose}
							</span>
						{/if}
					</span>
					<span class={['shrink-0 text-[17px] tabular', c.amount > 0 && 'text-income']}>
						{c.amount > 0 ? '+' : ''}{formatEuro(c.amount)}
					</span>
				</label>
			</li>
		{/each}
	</ul>
{/snippet}

{#snippet heading(label: string, list: Candidate[])}
	<h2 class="mb-1.5 flex px-4 text-[13px] text-label-2 uppercase">
		<span class="flex-1">{label} ({list.length})</span>
		{#if ready}
			<button type="button" class="text-accent normal-case" onclick={() => toggle(list)}>
				{allTicked(list) ? 'Keine auswählen' : 'Alle auswählen'}
			</button>
		{/if}
	</h2>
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

	<form
		method="GET"
		role="search"
		class="mb-3 space-y-2"
		bind:this={filterForm}
		onsubmit={(e) => {
			e.preventDefault();
			apply();
		}}
	>
		<label class="flex items-center gap-2 rounded-[var(--radius-row)] bg-card px-4">
			<SearchIcon class="size-5 shrink-0 text-label-3" />
			<span class="sr-only">Buchungen suchen</span>
			<input
				type="search"
				name="q"
				value={data.filter.q}
				oninput={typed}
				placeholder="Empfänger oder Verwendungszweck"
				enterkeyhint="search"
				autocomplete="off"
				class="min-w-0 flex-1 bg-transparent py-2.5 text-[17px] outline-none placeholder:text-label-3"
			/>
		</label>
		<input type="hidden" name="zeigen" value={data.filter.show} />
		{#if several}
			<!-- One side of the transfer or both; the chosen chip is part of the form. -->
			<AccountChips
				legend="Konten"
				accounts={data.sides.map((side) => ({
					value: side.id,
					label: `${side.name} (${side.sign < 0 ? 'Ausgang' : 'Eingang'})`
				}))}
				selected={data.filter.account ? [data.filter.account] : []}
				multiple={false}
				allLabel="Alle Konten"
				onchange={(ids: string[]) =>
					void gotoReplace(
						resolve(
							`dauerposten/${data.item.id}/zuordnen${assignQuery({ ...data.filter, account: ids[0] ?? null })}`
						),
						{ reset: false }
					)}
				class="mb-0"
			/>
		{/if}
		<div
			class="divide-y-[0.5px] divide-separator overflow-hidden rounded-[var(--radius-row)] bg-card text-[17px]"
		>
			<label class="flex min-h-11 items-center gap-3 px-4">
				<span class="flex-1">Sortieren nach</span>
				<select
					name="sortierung"
					value={data.filter.sort}
					onchange={apply}
					class="min-w-0 bg-transparent text-right text-label-2 outline-none"
				>
					{#each ASSIGN_SORT as o (o.value)}
						<option value={o.value}>{o.label}</option>
					{/each}
				</select>
			</label>
			{#each [{ name: 'von', label: 'Gebucht ab', value: data.filter.from }, { name: 'bis', label: 'Gebucht bis', value: data.filter.to }] as d (d.name)}
				<label class="flex min-h-11 items-center gap-3 px-4">
					<span class="flex-1">{d.label}</span>
					<input
						type="date"
						name={d.name}
						value={d.value ?? ''}
						onchange={apply}
						class="min-w-0 bg-transparent text-right text-label-2 outline-none"
					/>
				</label>
			{/each}
		</div>
		{#if !ready}
			<button type="submit" class="kp-text-button px-4 text-[15px] text-accent">
				Filter anwenden
			</button>
		{/if}
	</form>

	<nav class="mb-6 flex flex-wrap items-center gap-2" aria-label="Buchungen anzeigen">
		{#each ASSIGN_SHOW as o (o.value)}
			{@const active = data.filter.show === o.value}
			{@const count =
				o.value === 'alle'
					? view.counts.all
					: o.value === 'passend'
						? view.counts.fitting
						: view.counts.others}
			<a
				href={href({ show: o.value })}
				data-sveltekit-reset="false"
				aria-current={active ? 'true' : undefined}
				class={[
					'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[15px]',
					active ? 'bg-accent text-accent-contrast' : 'bg-card text-accent'
				]}
			>
				{o.label}
				<span class="tabular opacity-70">{count}</span>
			</a>
		{/each}
		{#if isAssignFiltered(data.filter)}
			<a
				href={href({ q: '', account: null, from: null, to: null, show: 'alle' })}
				data-sveltekit-reset="false"
				class="ml-auto text-[15px] text-accent"
			>
				Filter zurücksetzen
			</a>
		{/if}
	</nav>

	{#if shown.length === 0}
		<div class="rounded-[var(--radius-card)] bg-card px-6 py-10 text-center">
			<p class="text-[17px] font-semibold">Keine Buchungen gefunden</p>
			<p class="mt-1 text-[15px] text-label-2">
				{isAssignFiltered(data.filter)
					? 'Ändere die Suche oder die Filter.'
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
					{#if selected.length}
						<span class="block text-[13px] text-label-2 tabular" data-selection-sum>
							zusammen {formatEuro(sum)}
						</span>
					{/if}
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
			{#if view.all}
				<section class="mb-8" aria-label="Buchungen">
					{@render heading('Buchungen', view.all)}
					{@render rows(view.all)}
				</section>
			{:else}
				{#if view.suggested.length}
					<section class="mb-8" aria-label="Passt zum Dauerposten">
						{@render heading('Passt zum Dauerposten', view.suggested)}
						{@render rows(view.suggested)}
						<p class="mt-1.5 px-4 text-[13px] text-label-2">
							Der Name passt (auch der Händler bei PayPal) oder der Betrag ist einer, den der
							Dauerposten hatte.
						</p>
					</section>
				{/if}
				{#if view.others.length}
					<section class="mb-8" aria-label="Weitere Buchungen">
						{@render heading('Weitere Buchungen', view.others)}
						{@render rows(view.others)}
					</section>
				{/if}
			{/if}
			{#if data.more}
				<p class="mb-6 px-4 text-[13px] text-label-2">
					Es gibt noch mehr Buchungen. Grenze den Zeitraum ein oder suche, um ältere zu finden.
				</p>
			{/if}
		</form>
	{/if}
</Page>
