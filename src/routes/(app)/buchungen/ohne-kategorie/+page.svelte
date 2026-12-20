<script lang="ts">
	import { bookingCard } from '#lib/booking-card.js';
	import { hoverCard } from '#lib/hover.js';
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import CircleCheck from '@lucide/svelte/icons/circle-check';
	import SearchIcon from '@lucide/svelte/icons/search';
	import Sparkles from '@lucide/svelte/icons/sparkles';
	import Page from '#lib/components/Page.svelte';
	import Sheet from '#lib/components/Sheet.svelte';
	import Button from '#lib/components/Button.svelte';
	import ToggleField from '#lib/components/ToggleField.svelte';
	import Logo from '#lib/components/Logo.svelte';
	import AltNameToggle from '#lib/components/AltNameToggle.svelte';
	import HelpLink from '#lib/components/HelpLink.svelte';
	import { accountColorCss } from '#lib/colors.js';
	import { formatEuro } from '#lib/money.js';
	import { formatDay } from '#lib/dates.js';
	import {
		MAX_BULK,
		categorizedShare,
		commonSuggestion,
		pickedIds,
		selectionSummary,
		suggestionReason
	} from '#lib/uncategorized.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	type Item = (typeof data.items)[number];

	let open = $state(false);
	let current: Item | null = $state(null);
	let sheetKey = $state(0);
	let pending = $state(false);
	let search = $state('');

	function show(item: Item, e?: MouseEvent) {
		// Without JavaScript the row opens the booking's page.
		e?.preventDefault();
		current = item;
		search = '';
		sheetKey++;
		open = true;
	}

	/** "Auswählen": rows get checkboxes, the bar above the list gives all ticked one category. */
	let selecting = $state(false);
	let ticked = $state<string[]>([]);
	let manyOpen = $state(false);
	const picked = $derived(pickedIds(data.items, ticked));
	const summary = $derived(selectionSummary(data.items, picked));
	const shared = $derived(commonSuggestion(data.items, picked));
	const allTicked = $derived(
		data.items.length > 0 && data.items.slice(0, MAX_BULK).every((i) => picked.includes(i.id))
	);

	function toggleAll() {
		ticked = allTicked ? [] : data.items.slice(0, MAX_BULK).map((i) => i.id);
	}

	function stopSelecting() {
		selecting = false;
		ticked = [];
	}

	function showMany() {
		search = '';
		manyOpen = true;
	}

	const countText = (n: number) => (n === 1 ? 'Eine Buchung' : `${n} Buchungen`);

	const categoryLabel = (id: string) => data.categories[id]?.label ?? 'Kategorie';
	const categoryColor = (id: string) => accountColorCss(data.categories[id]?.color ?? 'gray');

	const done = $derived(form && 'done' in form ? form.done : null);
	const error = $derived(form && 'error' in form ? form.error : null);
	const doneText = $derived.by(() => {
		if (!done) return null;
		if (!done.count) return 'Es gab nichts mehr einzuordnen.';
		const what = done.count === 1 ? 'Eine Buchung' : `${done.count} Buchungen`;
		return done.categoryId
			? `${what} → ${categoryLabel(done.categoryId)} eingeordnet.`
			: `${what} nach Vorschlag eingeordnet.`;
	});

	/** The chosen filter as a category (null for all/with/without). */
	const filterCategory = $derived(data.filter && data.categories[data.filter] ? data.filter : null);
	const acceptable = $derived(
		data.matching > 0 && (filterCategory !== null || data.filter === 'mit')
	);

	function href(param: string | null, extra = '') {
		const q = [param ? `vorschlag=${encodeURIComponent(param)}` : '', extra]
			.filter(Boolean)
			.join('&');
		return q ? resolve(`buchungen/ohne-kategorie?${q}`) : resolve('buchungen/ohne-kategorie');
	}

	const moreHref = $derived(href(data.filter, `anzahl=${data.limit + 100}`));

	/** Categories of the sheet, narrowed by the search field. */
	const groups = $derived.by(() => {
		const q = search.trim().toLowerCase();
		if (!q) return data.tree;
		return data.tree
			.map((m) =>
				m.name.toLowerCase().includes(q)
					? m
					: { ...m, children: m.children.filter((c) => c.name.toLowerCase().includes(q)) }
			)
			.filter((m) => m.name.toLowerCase().includes(q) || m.children.length);
	});

	const sharePercent = $derived(
		Math.round(categorizedShare(data.recent.total, data.recent.open) * 100)
	);
</script>

{#snippet categoryPicker(formId?: string)}
	<label class="mb-4 flex items-center gap-2 rounded-[var(--radius-row)] bg-card px-4">
		<SearchIcon class="size-5 shrink-0 text-label-3" />
		<span class="sr-only">Kategorie suchen</span>
		<input
			type="search"
			bind:value={search}
			placeholder="Kategorie suchen"
			class="min-w-0 flex-1 bg-transparent py-2.5 text-[17px] outline-none placeholder:text-label-3"
		/>
	</label>

	<div role="group" aria-label="Kategorien">
		{#each groups as m (m.id)}
			<div class="mb-4">
				<h3 class="mb-1.5 flex items-center gap-2 px-4 text-[13px] text-label-2 uppercase">
					<span
						class="size-2.5 rounded-full"
						style:background-color={accountColorCss(m.color ?? 'gray')}
						aria-hidden="true"
					></span>
					{m.name}
				</h3>
				<div class="flex flex-wrap gap-2">
					<button
						type="submit"
						form={formId}
						name="categoryId"
						value={m.id}
						disabled={pending}
						aria-label="{m.name} (allgemein)"
						class="rounded-full bg-card px-4 py-2 text-[15px] text-accent active:opacity-60 disabled:opacity-40"
					>
						{m.name} (allgemein)
					</button>
					{#each m.children as c (c.id)}
						<button
							type="submit"
							form={formId}
							name="categoryId"
							value={c.id}
							disabled={pending}
							aria-label="{m.name} › {c.name}"
							class="rounded-full bg-card px-4 py-2 text-[15px] text-accent active:opacity-60 disabled:opacity-40"
						>
							{c.name}
						</button>
					{/each}
				</div>
			</div>
		{:else}
			<p class="px-4 text-[15px] text-label-2">Keine Kategorie passt zur Suche.</p>
		{/each}
	</div>
{/snippet}

<Page title="Ohne Kategorie" back={{ path: 'buchungen', label: 'Buchungen' }}>
	{#snippet actions()}
		{#if data.items.length}
			<button
				type="button"
				aria-pressed={selecting}
				onclick={() => (selecting ? stopSelecting() : (selecting = true))}
				class="h-11 rounded-full px-4 text-[17px] text-accent glass active:opacity-60"
			>
				{selecting ? 'Fertig' : 'Auswählen'}
			</button>
		{/if}
	{/snippet}

	{#if doneText}
		<p role="status" class="mb-4 rounded-[var(--radius-row)] bg-card px-4 py-3 text-[15px]">
			{doneText}
		</p>
	{/if}

	<section class="kp-span mb-6" aria-label="Fehlende Kategorien">
		<div class="grid grid-cols-2 gap-3 md:grid-cols-4">
			<div class="rounded-[var(--radius-row)] bg-card px-4 py-3" data-stat="count">
				<p class="text-[13px] text-label-2">Ohne Kategorie</p>
				<p class="text-[22px] font-semibold tabular">{data.stats.count}</p>
				<p class="text-[13px] text-label-2">
					{data.stats.oldest ? `seit ${formatDay(data.stats.oldest)}` : 'alles eingeordnet'}
				</p>
			</div>
			<div class="rounded-[var(--radius-row)] bg-card px-4 py-3" data-stat="expenses">
				<p class="text-[13px] text-label-2">Ausgaben ohne Kategorie</p>
				<p class="text-[22px] font-semibold tabular">{formatEuro(data.stats.expenses)}</p>
				<p class="text-[13px] text-label-2 tabular">
					Eingänge +{formatEuro(data.stats.income)}
				</p>
			</div>
			<div class="rounded-[var(--radius-row)] bg-card px-4 py-3" data-stat="suggested">
				<p class="text-[13px] text-label-2">Mit Vorschlag</p>
				<p class="text-[22px] font-semibold tabular">{data.stats.withSuggestion}</p>
				<p class="text-[13px] text-label-2">
					{data.stats.withSuggestion ? 'mit einem Tipp erledigt' : 'keine Vorschläge'}
				</p>
			</div>
			<!-- Same build as the other tiles: label, figure, explanation. -->
			<div class="rounded-[var(--radius-row)] bg-card px-4 py-3" data-stat="share">
				<p class="text-[13px] text-label-2">Eingeordnet</p>
				<p class="text-[22px] font-semibold tabular">{sharePercent} %</p>
				<div class="my-1 h-1.5 overflow-hidden rounded-full bg-fill" aria-hidden="true">
					<div class="h-full rounded-full bg-success" style:width="{sharePercent}%"></div>
				</div>
				<p class="text-[13px] text-label-2">der Ausgaben der letzten {data.shareDays} Tage</p>
			</div>
		</div>

		{#if data.stats.payees.length}
			<h2 class="mt-6 mb-1.5 px-4 text-[13px] text-label-2 uppercase">Häufigste Empfänger</h2>
			<ul
				class="divide-y-[0.5px] divide-separator overflow-hidden rounded-[var(--radius-row)] bg-card"
				aria-label="Häufigste Empfänger ohne Kategorie"
			>
				{#each data.stats.payees as p (p.key)}
					{@const head = data.heads.find((h) => h.id === p.firstId)}
					<li>
						<a
							href={resolve(`buchungen/${p.firstId}`)}
							onclick={(e) => head && show(head, e)}
							class="flex min-h-11 items-center gap-3 px-4 py-2 active:bg-fill"
						>
							<span class="min-w-0 flex-1 truncate text-accent">{p.name}</span>
							<span class="shrink-0 text-[15px] text-label-2 tabular">
								{p.count} × · {formatEuro(p.sum)}
							</span>
						</a>
					</li>
				{/each}
			</ul>
		{/if}
	</section>

	{#if data.stats.count}
		<nav class="kp-span mb-3" aria-label="Nach Vorschlag filtern">
			<ul class="flex flex-wrap gap-2">
				{#each data.options as o (o.param ?? 'all')}
					{@const active = (data.filter ?? null) === o.param}
					<li>
						<a
							href={href(o.param)}
							data-sveltekit-reset="false"
							aria-current={active ? 'true' : undefined}
							class={[
								'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[15px]',
								active ? 'bg-accent text-accent-contrast' : 'bg-card text-accent'
							]}
						>
							{#if o.color !== undefined}
								<span
									class="size-2.5 rounded-full"
									style:background-color={accountColorCss(o.color ?? 'gray')}
									aria-hidden="true"
								></span>
							{/if}
							{o.label}
							<span class="tabular opacity-70">{o.count}</span>
						</a>
					</li>
				{/each}
			</ul>
		</nav>
	{/if}

	{#if acceptable}
		<form
			method="POST"
			action="?/accept"
			class="kp-span mb-6 rounded-[var(--radius-row)] bg-card p-4"
			aria-label="Vorschläge übernehmen"
			use:enhance={() => {
				pending = true;
				return async ({ update }) => {
					pending = false;
					await update();
				};
			}}
		>
			<input type="hidden" name="categoryId" value={filterCategory ?? ''} />
			<p class="mb-3 flex items-center gap-2 text-[15px]">
				<Sparkles class="size-5 shrink-0 text-accent" />
				{#if filterCategory}
					{data.matching === 1 ? 'Eine Buchung' : `${data.matching} Buchungen`} sollen nach Vorschlag
					zu „{categoryLabel(filterCategory)}“.
				{:else}
					{data.matching === 1 ? 'Eine Buchung hat' : `${data.matching} Buchungen haben`} einen Vorschlag.
				{/if}
			</p>
			<Button type="submit" disabled={pending}>
				{filterCategory ? 'Vorschlag für alle übernehmen' : 'Alle Vorschläge übernehmen'}
			</Button>
		</form>
	{/if}

	<AltNameToggle prefs={data.altNames} class="mb-6" />

	{#if data.stats.count === 0}
		<div class="kp-span rounded-[var(--radius-card)] bg-card px-6 py-12 text-center">
			<CircleCheck class="mx-auto mb-3 size-10 text-success" />
			<p class="text-[17px] font-semibold">Alles eingeordnet</p>
			<p class="mt-1 text-[15px] text-label-2">Jede Buchung deiner Konten hat eine Kategorie.</p>
		</div>
	{:else if data.items.length === 0}
		<div class="kp-span rounded-[var(--radius-card)] bg-card px-6 py-12 text-center">
			<SearchIcon class="mx-auto mb-3 size-10 text-label-3" />
			<p class="text-[17px] font-semibold">Keine Buchungen</p>
			<p class="mt-1 text-[15px] text-label-2">Zu diesem Filter gibt es keine Buchung mehr.</p>
		</div>
	{:else if selecting}
		<form
			id="uncategorized-selection"
			method="POST"
			action="?/assignMany"
			class="kp-span"
			use:enhance={() => {
				pending = true;
				return async ({ result, update }) => {
					pending = false;
					if (result.type === 'success') {
						manyOpen = false;
						stopSelecting();
					}
					await update();
				};
			}}
		>
			<!-- Stays below the title bar while the list scrolls. -->
			<div
				class="sticky top-[calc(env(safe-area-inset-top)+3.75rem)] z-20 mb-4 rounded-[var(--radius-row)] bg-card px-4 py-2.5 shadow-md"
				role="group"
				aria-label="Auswahl"
			>
				<div class="flex items-center gap-3">
					<p class="min-w-0 flex-1 text-[15px]" data-selection-summary>
						{#if summary.count}
							{countText(summary.count)} ausgewählt ·
							<span class="tabular">{formatEuro(summary.sum)}</span>
						{:else}
							Nichts ausgewählt
						{/if}
					</p>
					<button type="button" class="kp-text-button text-[15px] text-accent" onclick={toggleAll}>
						{allTicked ? 'Keine auswählen' : 'Alle auswählen'}
					</button>
				</div>
				<button
					type="button"
					disabled={pending || summary.count === 0}
					onclick={showMany}
					class="mt-2 rounded-full bg-accent px-4 py-1.5 text-[15px] font-semibold text-accent-contrast disabled:opacity-40"
				>
					Kategorie zuordnen
				</button>
			</div>
			<section class="mb-6" aria-label="Buchungen ohne Kategorie">
				<ul
					class="divide-y-[0.5px] divide-separator overflow-hidden rounded-[var(--radius-row)] bg-card"
				>
					{#each data.items as b (b.id)}
						<li>
							<label
								class="flex min-h-14 cursor-pointer items-center gap-3 px-4 py-2 active:bg-fill"
							>
								<input
									type="checkbox"
									name="id"
									value={b.id}
									bind:group={ticked}
									aria-label="{b.title} auswählen"
									class="size-5 shrink-0 accent-[var(--color-accent)]"
								/>
								<Logo name={b.logoName ?? b.title} logo={b.logo} />
								<span class="min-w-0 flex-1">
									<span class="block truncate text-[17px]">{b.title}</span>
									<span class="block truncate text-[13px] text-label-2">
										{formatDay(b.bookingDate)} · {b.accountName}{b.suggestion
											? ` · Vorschlag: ${categoryLabel(b.suggestion.categoryId)}`
											: ''}
									</span>
								</span>
								<span class={['shrink-0 text-[17px] tabular', b.amount > 0 && 'text-income']}>
									{b.amount > 0 ? '+' : ''}{formatEuro(b.amount)}
								</span>
							</label>
						</li>
					{/each}
				</ul>
			</section>
		</form>
	{:else}
		<section class="kp-flow mb-6" aria-label="Buchungen ohne Kategorie">
			<ul
				class="divide-y-[0.5px] divide-separator overflow-hidden rounded-[var(--radius-row)] bg-card"
			>
				{#each data.items as b (b.id)}
					<li
						use:hoverCard={() =>
							bookingCard(
								{
									...b,
									category: null,
									extra: [
										...(b.bankCategory
											? [{ label: 'Kategorie der Bank', value: b.bankCategory }]
											: []),
										...(b.suggestion
											? [{ label: 'Vorschlag', value: categoryLabel(b.suggestion.categoryId) }]
											: [])
									]
								},
								b.title,
								'Klicken zum Einordnen'
							)}
					>
						<a
							href={resolve(`buchungen/${b.id}`)}
							onclick={(e) => show(b, e)}
							class="flex min-h-14 items-center gap-3 px-4 py-2 active:bg-fill"
						>
							<Logo name={b.logoName ?? b.title} logo={b.logo} />
							<span class="min-w-0 flex-1">
								<span class="block truncate text-[17px]">{b.title}</span>
								<span class="block truncate text-[13px] text-label-2">
									{formatDay(b.bookingDate)} · {b.accountName}
								</span>
								{#if b.suggestion}
									<span
										class="mt-0.5 flex items-start gap-1 text-[13px] text-accent"
										data-suggestion={categoryLabel(b.suggestion.categoryId)}
									>
										<span
											class="mt-[5px] size-2 shrink-0 rounded-full"
											style:background-color={categoryColor(b.suggestion.categoryId)}
											aria-hidden="true"
										></span>
										<span class="min-w-0">Vorschlag: {categoryLabel(b.suggestion.categoryId)}</span>
									</span>
								{/if}
							</span>
							<span class={['shrink-0 text-[17px] tabular', b.amount > 0 && 'text-income']}>
								{b.amount > 0 ? '+' : ''}{formatEuro(b.amount)}
							</span>
						</a>
					</li>
				{/each}
			</ul>
		</section>

		{#if data.more}
			<a
				href={moreHref}
				class="kp-span block rounded-[var(--radius-row)] bg-card px-4 py-3 text-center text-accent"
				data-sveltekit-reset="false"
			>
				Weitere Buchungen anzeigen
			</a>
		{/if}
	{/if}

	<HelpLink
		chapter="buchungen-und-import"
		anchor="buchungen-ohne-kategorie"
		label="Hilfe zu Buchungen ohne Kategorie"
	/>
</Page>

<Sheet bind:open title="Kategorie zuordnen" large>
	{#if current}
		{@const b = current}
		{@const similar = data.similar[b.id] ?? 0}
		<div class="mb-4 rounded-[var(--radius-row)] bg-card px-4 py-3">
			<div class="flex items-center gap-3">
				<Logo name={b.logoName ?? b.title} logo={b.logo} />
				<p class="min-w-0 flex-1 text-[17px] font-semibold break-words">{b.title}</p>
				<p class={['shrink-0 text-[17px] font-semibold tabular', b.amount > 0 && 'text-income']}>
					{b.amount > 0 ? '+' : ''}{formatEuro(b.amount)}
				</p>
			</div>
			<p class="mt-1 text-[13px] text-label-2">
				{formatDay(b.bookingDate)} · {b.accountName}{b.bookingText ? ` · ${b.bookingText}` : ''}
			</p>
			{#if b.purpose && b.purpose !== b.title}
				<p class="mt-2 text-[15px] break-words">{b.purpose}</p>
			{/if}
			{#if b.bankCategory}
				<p class="mt-1 text-[13px] text-label-2">Kategorie der Bank: {b.bankCategory}</p>
			{/if}
			<a href={resolve(`buchungen/${b.id}`)} class="mt-2 inline-block text-[15px] text-accent">
				Buchung öffnen
			</a>
		</div>

		{#if error}
			<p role="alert" class="mb-4 px-4 text-[15px] text-danger">{error}</p>
		{/if}

		<form
			id="assign-category"
			method="POST"
			action="?/assign"
			use:enhance={() => {
				pending = true;
				return async ({ result, update }) => {
					pending = false;
					if (result.type === 'success') open = false;
					await update();
				};
			}}
		>
			<input type="hidden" name="bookingId" value={b.id} />
			{#key sheetKey}
				{#if similar > 0}
					<ul class="mb-4 overflow-hidden rounded-[var(--radius-row)] bg-card">
						<ToggleField
							name="similar"
							label={similar === 1
								? 'Auch die gleichartige Buchung'
								: `Auch die ${similar} gleichartigen Buchungen`}
							hint="vom selben Empfänger, ebenfalls ohne Kategorie"
							initial
						/>
					</ul>
				{/if}
			{/key}

			{#if b.suggestion}
				<div class="mb-5">
					<Button
						type="submit"
						name="categoryId"
						value={b.suggestion.categoryId}
						disabled={pending}
					>
						Vorschlag: {categoryLabel(b.suggestion.categoryId)}
					</Button>
					<p class="mt-1.5 px-4 text-center text-[13px] text-label-2">
						{suggestionReason(b.suggestion)}
					</p>
				</div>
			{/if}

			{@render categoryPicker()}
		</form>
	{/if}
</Sheet>

<Sheet bind:open={manyOpen} title="Auswahl einordnen" large>
	<div class="mb-4 rounded-[var(--radius-row)] bg-card px-4 py-3">
		<p class="text-[17px] font-semibold">{countText(summary.count)}</p>
		<p class="mt-1 text-[13px] text-label-2 tabular">zusammen {formatEuro(summary.sum)}</p>
	</div>
	{#if error}
		<p role="alert" class="mb-4 px-4 text-[15px] text-danger">{error}</p>
	{/if}
	{#if shared}
		<div class="mb-5">
			<Button
				type="submit"
				form="uncategorized-selection"
				name="categoryId"
				value={shared}
				disabled={pending}
			>
				Vorschlag: {categoryLabel(shared)}
			</Button>
			<p class="mt-1.5 px-4 text-center text-[13px] text-label-2">
				Alle ausgewählten Buchungen haben diesen Vorschlag.
			</p>
		</div>
	{/if}
	{@render categoryPicker('uncategorized-selection')}
</Sheet>
