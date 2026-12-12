<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import type { SubmitFunction } from '$app/forms';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import Page from '#lib/components/Page.svelte';
	import Sheet from '#lib/components/Sheet.svelte';
	import Button from '#lib/components/Button.svelte';
	import { formatDateTime } from '#lib/dates.js';
	import {
		TRASH_DAYS,
		TRASH_TYPE_LABELS,
		TRASH_TYPE_PLURALS,
		daysLeft,
		entriesText,
		purgedText,
		restoredText,
		trashQuery,
		type TrashType
	} from '#lib/trash.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	type Item = (typeof data.items)[number];

	let emptyOpen = $state(false);
	let purgeOpen = $state(false);
	/** "Auswählen": rows get checkboxes, the bar below the title acts on all ticked ones. */
	let selecting = $state(false);
	let ticked = $state<string[]>([]);
	let pending = $state(false);

	const selectable = (item: Item) => item.canRestore || data.isAdmin;
	/** Ticked and still visible (filter, restored ones gone). */
	const selected = $derived.by(() => {
		const present = new Set(data.items.filter(selectable).map((i) => i.id));
		return ticked.filter((id) => present.has(id));
	});
	const allTicked = $derived(
		data.items.some(selectable) &&
			data.items.filter(selectable).every((i) => selected.includes(i.id))
	);

	function toggleAll() {
		const ids = data.items.filter(selectable).map((i) => i.id);
		ticked = allTicked
			? selected.filter((id) => !ids.includes(id))
			: [...new Set([...selected, ...ids])];
	}

	function stopSelecting() {
		selecting = false;
		ticked = [];
	}

	/** Action with the filter attached, so the page stays on it after sending without JavaScript. */
	function action(name: string) {
		const q = trashQuery(data.filter);
		return q ? `?/${name}&${q}` : `?/${name}`;
	}

	function filterHref(param: string | null) {
		return param ? resolve(`papierkorb?art=${param}`) : resolve('papierkorb');
	}

	const afterMany: SubmitFunction = () => {
		pending = true;
		return async ({ result, update }) => {
			await update();
			pending = false;
			purgeOpen = false;
			if (result.type === 'success') stopSelecting();
		};
	};

	function typeLabel(t: string) {
		return TRASH_TYPE_LABELS[t as TrashType] ?? t;
	}

	/** "noch 12 Tage", "noch 1 Tag" */
	function remaining(deletedAt: Date) {
		const days = daysLeft(deletedAt);
		return `noch ${days} ${days === 1 ? 'Tag' : 'Tage'}`;
	}
</script>

{#snippet info(item: Item)}
	<span class="min-w-0 flex-1">
		<span class="block truncate text-[17px]">{item.label}</span>
		<!-- Wraps: the days left at the end must stay readable on phones. -->
		<span class="block text-[13px] text-label-2">
			{typeLabel(item.entityType)} · gelöscht {formatDateTime(item.deletedAt)}{data.isAdmin &&
			item.deletedByName
				? ` von ${item.deletedByName}`
				: ''} ·
			<span class="whitespace-nowrap">{remaining(item.deletedAt)}</span>
		</span>
	</span>
{/snippet}

<Page title="Papierkorb" back={{ path: 'mehr', label: 'Mehr' }}>
	{#snippet actions()}
		{#if data.items.some(selectable)}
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

	{#if form && 'message' in form && form.message}
		<p
			role="alert"
			class="mb-4 rounded-[var(--radius-row)] bg-card px-4 py-3 text-[15px] text-danger"
		>
			{form.message}
		</p>
	{:else if form && 'restored' in form}
		<p role="status" class="mb-4 rounded-[var(--radius-row)] bg-card px-4 py-3 text-[15px]">
			„{form.restored}“ ist wiederhergestellt.
		</p>
	{:else if form?.restoredMany}
		{#if form.restoredMany.length}
			<p role="status" class="mb-4 rounded-[var(--radius-row)] bg-card px-4 py-3 text-[15px]">
				{restoredText(form.restoredMany)}
			</p>
		{/if}
		{#if form.failed?.length}
			<div
				role="alert"
				class="mb-4 rounded-[var(--radius-row)] bg-card px-4 py-3 text-[15px] text-danger"
			>
				<p>
					{entriesText(form.failed.length)} nicht wiederhergestellt:
				</p>
				<ul class="mt-1 list-disc pl-5">
					{#each form.failed as f, i (i)}
						<li class="break-words">{f.label ? `„${f.label}“: ` : ''}{f.message}</li>
					{/each}
				</ul>
			</div>
		{/if}
	{:else if form?.purgedMany !== undefined}
		<p role="status" class="mb-4 rounded-[var(--radius-row)] bg-card px-4 py-3 text-[15px]">
			{purgedText(form.purgedMany)}
		</p>
	{:else if form && 'purged' in form}
		<p role="status" class="mb-4 rounded-[var(--radius-row)] bg-card px-4 py-3 text-[15px]">
			Endgültig gelöscht.
		</p>
	{/if}

	{#if data.total === 0 && !data.filter}
		<div class="rounded-[var(--radius-card)] bg-card px-6 py-12 text-center">
			<Trash2 class="mx-auto mb-3 size-10 text-label-3" />
			<p class="text-[17px] font-semibold">Der Papierkorb ist leer</p>
			<p class="mt-1 text-[15px] text-label-2">
				Gelöschte Buchungen, Dauerposten, Kategorien, Sparziele, Vorlagen, Tags und Regeln lassen
				sich hier {TRASH_DAYS} Tage lang wiederherstellen.
			</p>
		</div>
	{:else}
		<nav class="kp-span mb-3" aria-label="Nach Art filtern">
			<ul class="flex flex-wrap gap-2">
				{#each data.options as o (o.param ?? 'all')}
					{@const active = data.filter === o.type}
					<li>
						<a
							href={filterHref(o.param)}
							data-sveltekit-reset="false"
							aria-current={active ? 'true' : undefined}
							class={[
								'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[15px]',
								active ? 'bg-accent text-accent-contrast' : 'bg-card text-accent'
							]}
						>
							{o.label}
							<span class="tabular opacity-70">{o.count}</span>
						</a>
					</li>
				{/each}
			</ul>
		</nav>

		{#if data.items.length === 0}
			<div class="rounded-[var(--radius-card)] bg-card px-6 py-10 text-center">
				<p class="text-[17px] font-semibold">
					Keine {data.filter ? TRASH_TYPE_PLURALS[data.filter] : 'Einträge'} im Papierkorb
				</p>
				<a href={filterHref(null)} data-sveltekit-reset="false" class="mt-1 block text-accent">
					Alle anzeigen
				</a>
			</div>
		{:else if selecting}
			<form
				id="trash-selection"
				method="POST"
				action={action('restoreMany')}
				use:enhance={afterMany}
			>
				<!-- Stays below the title bar while the list scrolls. -->
				<div
					class="sticky top-[calc(env(safe-area-inset-top)+3.75rem)] z-20 mb-4 rounded-[var(--radius-row)] bg-card px-4 py-2.5 shadow-md"
					role="group"
					aria-label="Auswahl"
				>
					<div class="flex items-center gap-3">
						<p class="min-w-0 flex-1 text-[15px]">
							{selected.length === 0
								? 'Nichts ausgewählt'
								: `${entriesText(selected.length)} ausgewählt`}
						</p>
						<button
							type="button"
							class="kp-text-button text-[15px] text-accent"
							onclick={toggleAll}
						>
							{allTicked ? 'Keine auswählen' : 'Alle auswählen'}
						</button>
					</div>
					<div class="mt-2 flex flex-wrap gap-2">
						<button
							type="submit"
							disabled={pending || selected.length === 0}
							class="rounded-full bg-accent px-4 py-1.5 text-[15px] font-semibold text-accent-contrast disabled:opacity-40"
						>
							{selected.length ? `${selected.length} wiederherstellen` : 'Wiederherstellen'}
						</button>
						{#if data.isAdmin}
							<button
								type="button"
								disabled={pending || selected.length === 0}
								onclick={() => (purgeOpen = true)}
								class="rounded-full bg-fill px-4 py-1.5 text-[15px] font-semibold text-danger disabled:opacity-40"
							>
								Endgültig löschen
							</button>
						{/if}
					</div>
				</div>
				<section aria-label="Gelöscht">
					<ul
						class="divide-y-[0.5px] divide-separator overflow-hidden rounded-[var(--radius-row)] bg-card"
					>
						{#each data.items as item (item.id)}
							<li aria-label={item.label}>
								<label
									class={[
										'flex items-center gap-3 px-4 py-2.5',
										selectable(item) ? 'cursor-pointer active:bg-fill' : 'opacity-60'
									]}
								>
									<input
										type="checkbox"
										name="id"
										value={item.id}
										bind:group={ticked}
										disabled={!selectable(item)}
										aria-label="{item.label} auswählen"
										class="size-5 shrink-0 accent-[var(--kp-accent)]"
									/>
									{@render info(item)}
								</label>
							</li>
						{/each}
					</ul>
				</section>
			</form>
		{:else}
			<section class="mb-8" aria-label="Gelöscht">
				<ul
					class="divide-y-[0.5px] divide-separator overflow-hidden rounded-[var(--radius-row)] bg-card"
				>
					{#each data.items as item (item.id)}
						<li class="flex items-center gap-3 px-4 py-2.5" aria-label={item.label}>
							{@render info(item)}
							<span class="flex shrink-0 flex-col items-end gap-1">
								{#if item.canRestore}
									<form method="POST" action={action('restore')} use:enhance>
										<input type="hidden" name="id" value={item.id} />
										<button
											type="submit"
											class="kp-text-button text-[15px] text-accent active:opacity-60"
											aria-label="{item.label} wiederherstellen"
										>
											Wiederherstellen
										</button>
									</form>
								{/if}
								{#if data.isAdmin}
									<form method="POST" action={action('purge')} use:enhance>
										<input type="hidden" name="id" value={item.id} />
										<button
											type="submit"
											class="kp-text-button text-[15px] text-danger active:opacity-60"
											aria-label="{item.label} endgültig löschen"
										>
											Löschen
										</button>
									</form>
								{/if}
							</span>
						</li>
					{/each}
				</ul>
				<p class="mt-1.5 px-4 text-[13px] text-label-2">
					Nach {TRASH_DAYS} Tagen wird Gelöschtes endgültig entfernt.
				</p>
			</section>
			{#if data.isAdmin}
				<Button
					type="button"
					variant="tinted"
					class="!text-danger"
					onclick={() => (emptyOpen = true)}
				>
					Papierkorb leeren
				</Button>
			{/if}
		{/if}
	{/if}
</Page>

{#if data.isAdmin}
	<Sheet bind:open={emptyOpen} title="Papierkorb leeren">
		<p class="mb-6 px-4 text-center text-[15px]">
			Alle Einträge werden endgültig gelöscht und lassen sich nicht mehr wiederherstellen.
		</p>
		<form
			method="POST"
			action="?/purge"
			use:enhance={() =>
				async ({ update }) => {
					emptyOpen = false;
					await update();
				}}
		>
			<Button type="submit" variant="destructive">Leeren</Button>
		</form>
	</Sheet>

	<Sheet bind:open={purgeOpen} title="Auswahl endgültig löschen">
		<p class="mb-6 px-4 text-center text-[15px]">
			{selected.length === 1
				? 'Der ausgewählte Eintrag wird endgültig gelöscht und lässt sich nicht mehr wiederherstellen.'
				: `${selected.length} Einträge werden endgültig gelöscht und lassen sich nicht mehr wiederherstellen.`}
		</p>
		<Button
			type="submit"
			variant="destructive"
			form="trash-selection"
			formaction={action('purgeMany')}
			disabled={pending || selected.length === 0}
		>
			Endgültig löschen
		</Button>
	</Sheet>
{/if}
