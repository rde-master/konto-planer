<script lang="ts">
	import { resolve } from '$app/paths';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import SearchIcon from '@lucide/svelte/icons/search';
	import CreditCard from '@lucide/svelte/icons/credit-card';
	import DonutChart from '#lib/components/DonutChart.svelte';
	import { accountColorCss } from '#lib/colors.js';
	import { formatEuro } from '#lib/money.js';
	import { donutSlices } from '#lib/dashboard.js';
	import { ALL_ACCOUNTS, NO_CATEGORY, listQuery, EMPTY_LIST_FILTER } from '#lib/recurring-list.js';
	import {
		accountTotals,
		categoryTotals,
		overallTotals,
		share,
		type CategoryTotal,
		type DashboardAccount,
		type DashboardItem
	} from '#lib/recurring-dashboard.js';

	/** Overview of the recurring items: monthly sums, the accounts and the categories. */
	let {
		items,
		accounts: visible,
		today,
		transfers = true
	}: {
		items: DashboardItem[];
		accounts: DashboardAccount[];
		today: string;
		/** "Umbuchungen mitzählen": false leaves transfers out of every sum. */
		transfers?: boolean;
	} = $props();

	const totals = $derived(overallTotals(items, today, transfers));
	const accounts = $derived(accountTotals(items, today, visible, transfers));
	const allCount = $derived(items.length);

	let side = $state<'expense' | 'income'>('expense');
	const categories = $derived(categoryTotals(items, side, today, transfers));
	const categorySum = $derived(categories.reduce((s, c) => s + c.amount, 0));
	const slices = $derived(
		donutSlices(
			categories.map((c) => ({
				name: c.name ?? 'Ohne Kategorie',
				amount: c.amount,
				color: c.color
			}))
		)
	);
	const sideLabel = $derived(side === 'expense' ? 'Ausgaben' : 'Einnahmen');

	function listOf(patch: Partial<typeof EMPTY_LIST_FILTER>) {
		return resolve(`dauerposten?${listQuery({ ...EMPTY_LIST_FILTER, ...patch })}`);
	}

	function categoryLink(c: CategoryTotal) {
		if (c.transfer) return listOf({ account: ALL_ACCOUNTS, kind: 'transfer' });
		return listOf({
			account: ALL_ACCOUNTS,
			kind: side,
			category: c.name ?? NO_CATEGORY
		});
	}

	/** Signed euro amount: "+1.234,00 €", "−870,00 €". */
	function signed(amount: number) {
		return `${amount > 0 ? '+' : amount < 0 ? '−' : ''}${formatEuro(Math.abs(amount))}`;
	}
</script>

<form
	method="GET"
	role="search"
	aria-label="Dauerposten filtern"
	class="kp-span mb-6"
	action={resolve('dauerposten')}
>
	<input type="hidden" name="konto" value={ALL_ACCOUNTS} />
	<label class="flex items-center gap-2 rounded-[var(--radius-row)] bg-card px-4">
		<SearchIcon class="size-5 shrink-0 text-label-3" />
		<span class="sr-only">Dauerposten suchen</span>
		<input
			type="search"
			name="q"
			placeholder="Name, Empfänger oder Kategorie"
			enterkeyhint="search"
			autocomplete="off"
			class="min-w-0 flex-1 bg-transparent py-2.5 text-[17px] outline-none placeholder:text-label-3"
		/>
	</label>
</form>

<section class="mb-8" aria-label="Pro Monat">
	<h2 class="mb-1.5 px-4 text-[13px] text-label-2 uppercase">Pro Monat</h2>
	<div class="rounded-[var(--radius-card)] bg-card p-4">
		<dl class="grid grid-cols-3 gap-2 text-center">
			<div>
				<dt class="text-[13px] text-label-2">Einnahmen</dt>
				<dd class="text-[17px] font-semibold text-income tabular sm:text-[24px]">
					{formatEuro(totals.income)}
				</dd>
			</div>
			<div>
				<dt class="text-[13px] text-label-2">Ausgaben</dt>
				<dd class="text-[17px] font-semibold tabular sm:text-[24px]">
					{formatEuro(totals.expense)}
				</dd>
			</div>
			<div>
				<dt class="text-[13px] text-label-2">Bleibt</dt>
				<dd
					class={[
						'text-[17px] font-semibold tabular sm:text-[24px]',
						totals.net < 0 ? 'text-danger' : 'text-income'
					]}
				>
					{signed(totals.net)}
				</dd>
			</div>
		</dl>
		{#if totals.income > 0}
			<!-- Expenses as a share of the income. -->
			<div
				class="mt-4 h-2.5 overflow-hidden rounded-full bg-fill"
				role="img"
				aria-label="Ausgaben sind {totals.quota} % der Einnahmen"
			>
				<div
					class={[
						'h-full rounded-full',
						totals.expense > totals.income ? 'bg-danger' : 'bg-accent'
					]}
					style:width="{Math.min(100, share(totals.expense, totals.income))}%"
				></div>
			</div>
		{/if}
		<p class="mt-2 text-[13px] text-label-2">
			{totals.running}
			{totals.running === 1 ? 'laufender Dauerposten' : 'laufende Dauerposten'}{totals.quota !==
			null
				? ` · Ausgaben = ${totals.quota} % der Einnahmen`
				: ''}
		</p>
	</div>
	<p class="mt-1.5 px-4 text-[13px] text-label-2" data-monthly-hint>
		Alles monatlich gerechnet: Jahresbeiträge zählen mit <strong class="font-semibold">1/12</strong>
		ihres Betrags, halbjährliche mit 1/6, vierteljährliche mit 1/3. Umbuchungen zwischen deinen Konten
		zählen als Ausgabe beim Konto, von dem sie abgehen, und als Einnahme beim Konto, auf dem sie ankommen.
		Die Dauerposten einer Kreditkarte stehen beim Konto, von dem die Abrechnung abgebucht wird.
	</p>
</section>

<section class="mb-8" aria-label="Konten">
	<h2 class="mb-1.5 px-4 text-[13px] text-label-2 uppercase">Konten</h2>
	<!-- Two cards side by side on a tablet; in a desktop column (from 80rem) one, else the names
	     and the card rows get squeezed. -->
	<ul class="grid gap-3 sm:grid-cols-2 xl:grid-cols-1">
		{#each accounts as a (a.id)}
			<li class="flex flex-col overflow-hidden rounded-[var(--radius-card)] bg-card">
				<a
					href={listOf({ account: a.id })}
					class="block flex-1 p-4 active:bg-fill"
					aria-label="{a.name}: {a.count} Dauerposten"
					data-account-card
				>
					<span class="flex items-center gap-2">
						<span
							class="size-3 shrink-0 rounded-full"
							style:background-color={accountColorCss(a.color)}
							aria-hidden="true"
						></span>
						<span class="min-w-0 flex-1 text-[17px] font-semibold break-words hyphens-auto">
							{a.name}
						</span>
						<span class="shrink-0 text-[13px] text-label-2">{a.count} Posten</span>
						<ChevronRight class="size-5 shrink-0 text-label-3" strokeWidth={2.5} />
					</span>
					<span class="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-[15px] tabular">
						<!-- Only what the account has; a row of zeros says nothing. Transfers count as
						     income where they arrive and as expenses where they leave. -->
						{#if a.income}
							<span class="text-label-2">Einnahmen</span>
							<span class="text-right text-income">{signed(a.income)}</span>
							{#if a.transferIn}
								<span class="col-span-2 -mt-1 text-right text-[13px] text-label-2">
									davon Umbuchungen {formatEuro(a.transferIn)}
								</span>
							{/if}
						{/if}
						{#if a.expense}
							<span class="text-label-2">Ausgaben</span>
							<span class="text-right">{signed(-a.expense)}</span>
							{#if a.transferOut}
								<span class="col-span-2 -mt-1 text-right text-[13px] text-label-2">
									davon Umbuchungen {formatEuro(a.transferOut)}
								</span>
							{/if}
							{#if a.cardOut}
								<span class="col-span-2 -mt-1 text-right text-[13px] text-label-2">
									davon {a.cards.length === 1 ? 'Kreditkarte' : 'Kreditkarten'}
									{formatEuro(a.cardOut)}
								</span>
							{/if}
						{/if}
						<span
							class="col-span-2 flex justify-between border-t-[0.5px] border-separator pt-1 font-semibold"
						>
							<span>Bleibt</span>
							<span class={[a.net < 0 && 'text-danger']} data-net>{signed(a.net)}</span>
						</span>
					</span>
					{#if a.income > 0}
						<!-- How much of what comes in goes out again. -->
						<span
							class="mt-3 block h-1.5 overflow-hidden rounded-full bg-income/25"
							aria-hidden="true"
						>
							<span
								class={[
									'block h-full rounded-full',
									a.expense > a.income ? 'bg-danger' : 'bg-label-2'
								]}
								style:width="{Math.min(100, share(a.expense, a.income))}%"
							></span>
						</span>
					{/if}
				</a>
				{#each a.cards as c (c.id)}
					<!-- The card's own items, debited from this account with the monthly bill. -->
					<a
						href={listOf({ account: c.id })}
						class="flex min-h-11 items-center gap-2 border-t-[0.5px] border-separator px-4 py-2.5 active:bg-fill"
						aria-label="{c.name}: {c.count} Dauerposten, {signed(-c.amount)} im Monat"
						data-card-share={c.id}
					>
						<CreditCard class="size-4 shrink-0" style="color: {accountColorCss(c.color)}" />
						<span class="min-w-0 flex-1 text-[15px] break-words">
							{c.name}
							<span class="block text-[13px] text-label-2">{c.count} Posten · monatlich</span>
						</span>
						<span class="shrink-0 text-[15px] tabular">{signed(-c.amount)}</span>
						<ChevronRight class="size-5 shrink-0 text-label-3" strokeWidth={2.5} />
					</a>
				{/each}
			</li>
		{/each}
	</ul>
	<a
		href={listOf({ account: ALL_ACCOUNTS })}
		class="mt-3 flex min-h-11 items-center gap-3 rounded-[var(--radius-row)] bg-card px-4 py-2.5 text-accent active:bg-fill"
	>
		<span class="flex-1 text-[17px]">Alle Dauerposten</span>
		<span class="text-label-2 tabular">{allCount}</span>
		<ChevronRight class="size-5 shrink-0 text-label-3" strokeWidth={2.5} />
	</a>
</section>

<section class="mb-8" aria-label="Kategorien">
	<h2 class="mb-1.5 flex items-center gap-2 px-4 text-[13px] text-label-2 uppercase">
		<span class="flex-1">Kategorien</span>
	</h2>
	<div
		class="mb-3 grid grid-cols-2 rounded-[10px] bg-fill p-0.5 text-[15px]"
		role="group"
		aria-label="Kategorien von"
	>
		{#each [['expense', 'Ausgaben'], ['income', 'Einnahmen']] as const as [value, label] (value)}
			<button
				type="button"
				aria-pressed={side === value}
				onclick={() => (side = value)}
				class={[
					'rounded-[8px] py-1.5',
					side === value ? 'bg-segment font-semibold shadow-sm' : 'text-label-2'
				]}
			>
				{label}
			</button>
		{/each}
	</div>
	{#if categories.length}
		{#key side}
			<DonutChart
				{slices}
				label="{sideLabel} der Dauerposten nach Kategorie"
				center={formatEuro(categorySum)}
				legend={false}
			/>
		{/key}
		<ul
			class="mt-3 divide-y-[0.5px] divide-separator overflow-hidden rounded-[var(--radius-row)] bg-card"
			aria-label="{sideLabel} je Kategorie"
		>
			{#each categories as c (c.transfer ? '\u0000transfer' : (c.name ?? ''))}
				<li>
					<a
						href={categoryLink(c)}
						class="flex min-h-11 items-center gap-3 px-4 py-2.5 active:bg-fill"
						data-category-total={c.transfer ? 'transfer' : (c.name ?? NO_CATEGORY)}
					>
						<span
							class="size-3 shrink-0 rounded-full"
							style:background-color={accountColorCss(c.color)}
							aria-hidden="true"
						></span>
						<span class="min-w-0 flex-1">
							<span class="flex items-baseline gap-2">
								<span class="min-w-0 flex-1 truncate text-[17px]">
									{c.name ?? 'Ohne Kategorie'}
								</span>
								<span class="shrink-0 text-[17px] tabular">{formatEuro(c.amount)}</span>
							</span>
							<span
								class="mt-1 block h-1.5 overflow-hidden rounded-full bg-fill"
								aria-hidden="true"
							>
								<span
									class="block h-full rounded-full"
									style:width="{share(c.amount, categorySum)}%"
									style:background-color={accountColorCss(c.color)}
								></span>
							</span>
							<!-- Wraps: the subcategories with their sums are the point of the line. -->
							<span class="mt-1 block text-[13px] break-words text-label-2 tabular">
								{share(c.amount, categorySum)} % · {c.count} Posten{c.subs.length > 1 ||
								(c.subs.length === 1 && c.subs[0].name !== 'allgemein')
									? ` · ${c.subs.map((s) => `${s.name} ${formatEuro(s.amount)}`).join(' · ')}`
									: ''}
							</span>
						</span>
						<ChevronRight class="size-5 shrink-0 text-label-3" strokeWidth={2.5} />
					</a>
				</li>
			{/each}
		</ul>
	{:else}
		<p class="rounded-[var(--radius-row)] bg-card px-4 py-3 text-[15px] text-label-2">
			Keine laufenden {sideLabel}.
		</p>
	{/if}
</section>
