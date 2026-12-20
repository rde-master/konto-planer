<script lang="ts">
	import { gotoReplace } from '#lib/back.svelte.js';
	import { resolve } from '$app/paths';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import Page from '#lib/components/Page.svelte';
	import AccountChips from '#lib/components/AccountChips.svelte';
	import BarChart from '#lib/components/BarChart.svelte';
	import PayeeReport from '#lib/components/PayeeReport.svelte';
	import ReportDrill from '#lib/components/ReportDrill.svelte';
	import TransferToggle from '#lib/components/TransferToggle.svelte';
	import { EMPTY_FILTER, filterQuery, type BookingFilter } from '#lib/search.js';
	import { NO_CATEGORY, type Drill } from '#lib/report-drill.js';
	import { accountColorCss } from '#lib/colors.js';
	import { formatEuro } from '#lib/money.js';
	import { formatDay } from '#lib/dates.js';
	import { monthLabel } from '#lib/tags.js';
	import { heatLevel, monthRange, savingsRate } from '#lib/reports.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const VIEWS = [
		{ value: 'kategorien', label: 'Kategorien' },
		{ value: 'empfaenger', label: 'Empfänger' },
		{ value: 'einaus', label: 'Ein/Aus' },
		{ value: 'fixkosten', label: 'Fixkosten' },
		{ value: 'preise', label: 'Preise' },
		{ value: 'kalender', label: 'Kalender' },
		{ value: 'vergleich', label: 'Vergleich' },
		{ value: 'kennzahlen', label: 'Kennzahlen' }
	] as const;

	/** Query string from pairs (empty values left out). */
	function qs(pairs: [string, string | number | null][]) {
		return pairs
			.filter(([, v]) => v !== null && v !== '')
			.map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`)
			.join('&');
	}

	/** The chosen accounts as query pairs (none: giro accounts and cards). */
	function kontoPairs(ids: string[] = data.accounts.chosen): [string, string][] {
		return ids.map((id) => ['konto', id]);
	}

	/**
	 * Query for this page; keeps the account choice and the chosen period (`carry`: the shared
	 * year and each view's own choice – `params` take precedence).
	 */
	function q(params: Record<string, string | number | null>) {
		const keys = Object.keys(params);
		// A period of its own sets the year itself; the carried one would be stale.
		const own = ['von', 'zeitraum', 'monat'].some((k) => keys.includes(k))
			? [...keys, 'jahr']
			: keys;
		return qs([
			...kontoPairs(),
			...data.carry.filter(([k]) => !own.includes(k)),
			...Object.entries(params)
		]);
	}

	function account(ids: string[]) {
		const query = qs([['ansicht', data.view], ...kontoPairs(ids), ...data.carry]);
		void gotoReplace(resolve(`auswertungen?${query}`), { reset: false });
	}

	/** 0.27 → "27 %" */
	function pct(v: number) {
		return `${Math.round(v * 100)} %`;
	}

	function short(month: string) {
		return new Date(`${month}-15T12:00:00Z`).toLocaleDateString('de-DE', { month: 'short' });
	}

	/** "Januar" (the year stands above the tiles). */
	function monthName(month: string) {
		return new Date(`${month}-15T12:00:00Z`).toLocaleDateString('de-DE', { month: 'long' });
	}

	/**
	 * Scrolls a row of chips sideways so that the current one is visible (phones: the chosen
	 * view or month would otherwise be cut off after a navigation).
	 */
	function showCurrent(nav: HTMLElement) {
		const current = nav.querySelector<HTMLElement>('[aria-current]');
		if (!current || nav.scrollWidth <= nav.clientWidth) return;
		nav.scrollLeft = current.offsetLeft - (nav.clientWidth - current.offsetWidth) / 2;
	}

	function percent(v: number) {
		const text = Math.abs(v * 100).toLocaleString('de-DE', { maximumFractionDigits: 1 });
		return `${v > 0 ? '+' : v < 0 ? '−' : ''}${text} %`;
	}

	// Tapping a category or a month shows the bookings behind it.
	let drill = $state<Drill | null>(null);
	function drillQuery(params: Record<string, string>) {
		return qs([...kontoPairs(), ...Object.entries(params)]);
	}

	/** The booking list with the chosen accounts (all accounts for the default choice). */
	function listLink(patch: Partial<BookingFilter>) {
		return filterQuery({ ...EMPTY_FILTER, accountIds: data.accounts.chosen, ...patch });
	}

	function categoryDrill(
		id: string | null,
		name: string,
		periods: { label: string; from: string; to: string }[]
	): Drill {
		return {
			title: name,
			sections: periods.map((p) => ({
				label: p.label,
				query: drillQuery({ kategorie: id ?? NO_CATEGORY, von: p.from, bis: p.to })
			})),
			link: id ? listLink({ categoryId: id, from: periods[0].from, to: periods[0].to }) : undefined
		};
	}

	function periodLabel(period: string) {
		return period.length === 4 ? `Jahr ${period}` : monthLabel(period);
	}

	function openCategory(id: string | null, name: string) {
		if (!data.range || !data.period) return;
		drill = categoryDrill(id, name, [{ label: periodLabel(data.period), ...data.range }]);
	}

	function openMonth(month: string) {
		const r = monthRange(month);
		drill = {
			title: monthLabel(month),
			sections: [
				{ label: 'Einnahmen', query: drillQuery({ richtung: 'in', von: r.from, bis: r.to }) },
				{ label: 'Ausgaben', query: drillQuery({ richtung: 'out', von: r.from, bis: r.to }) }
			],
			link: listLink({ from: r.from, to: r.to })
		};
	}

	let selectedDay = $state<string | null>(null);
	const maxHeat = $derived(
		'heat' in data && data.heat ? Math.max(0, ...data.heat.map((d) => d.amount)) : 0
	);
	/** Empty cells before the 1st (Monday first). */
	const offset = $derived(
		data.month ? (new Date(`${data.month}-01T12:00:00Z`).getUTCDay() + 6) % 7 : 0
	);
	const HEAT = ['bg-fill', 'bg-[#ff9500]/25', 'bg-[#ff9500]/45', 'bg-[#ff9500]/70', 'bg-[#ff3b30]'];
</script>

<Page title="Auswertungen">
	<nav
		aria-label="Ansicht"
		class="relative mb-4 flex gap-1 overflow-x-auto rounded-full bg-fill p-1"
		{@attach (nav: HTMLElement) => {
			void data.view;
			showCurrent(nav);
		}}
	>
		{#each VIEWS as v (v.value)}
			<a
				href={resolve(`auswertungen?${q({ ansicht: v.value })}`)}
				aria-current={data.view === v.value ? 'page' : undefined}
				class={[
					'flex-1 shrink-0 rounded-full px-3 py-1.5 text-center text-[13px] font-medium whitespace-nowrap',
					data.view === v.value ? 'bg-card shadow-sm' : 'text-label-2'
				]}
			>
				{v.label}
			</a>
		{/each}
	</nav>

	{#if data.view !== 'kennzahlen' && data.accounts.options.length > 1}
		<AccountChips
			legend="Konten"
			accounts={data.accounts.options}
			selected={data.accounts.chosen}
			allLabel={data.accounts.allLabel}
			onchange={account}
		/>
	{/if}
	<!-- Payees and prices leave transfers out anyway. -->
	<TransferToggle
		on={data.countTransfers}
		show={data.view !== 'empfaenger' && data.view !== 'preise'}
	/>

	{#if data.categories}
		<nav
			aria-label="Zeitraum"
			class="relative mb-4 flex gap-2 overflow-x-auto pb-1"
			{@attach (nav: HTMLElement) => {
				void data.period;
				showCurrent(nav);
			}}
		>
			{#each data.periods ?? [] as p (p)}
				<a
					href={resolve(`auswertungen?${q({ ansicht: 'kategorien', zeitraum: p })}`)}
					aria-current={data.period === p ? 'page' : undefined}
					class={[
						'shrink-0 rounded-full px-3 py-1 text-[15px] whitespace-nowrap',
						data.period === p ? 'bg-accent text-accent-contrast' : 'bg-card text-accent'
					]}
				>
					{p.length === 4 ? `Jahr ${p}` : monthLabel(p)}
				</a>
			{/each}
		</nav>
		{@const total = data.categories.reduce((s, c) => s + c.amount, 0)}
		<section class="kp-flow mb-8" aria-label="Ausgaben nach Kategorie">
			<h2 class="mb-1.5 flex px-4 text-[13px] text-label-2 uppercase">
				<span class="flex-1">Ausgaben nach Kategorie</span>
				<span class="tabular" aria-label="Ausgaben gesamt">{formatEuro(total)}</span>
			</h2>
			{#if data.categories.length}
				<ul
					class="divide-y-[0.5px] divide-separator overflow-hidden rounded-[var(--radius-row)] bg-card"
				>
					{#each data.categories as c (c.id ?? 'none')}
						<li aria-label={c.name} class="break-inside-avoid">
							<button
								type="button"
								class="block w-full px-4 py-2.5 text-left active:bg-fill"
								onclick={() => openCategory(c.id, c.name)}
								data-drill-category={c.id ?? NO_CATEGORY}
							>
								<span class="flex items-baseline gap-3">
									<span class="flex-1 truncate text-[17px] text-accent">{c.name}</span>
									<span class="tabular">{formatEuro(c.amount)}</span>
									<span class="w-12 text-right text-[13px] text-label-2 tabular">
										{Math.round((c.amount / total) * 100)} %
									</span>
								</span>
								<span class="mt-1.5 block h-2 overflow-hidden rounded-full bg-fill">
									<span
										class="block h-full rounded-full"
										style:width="{Math.max(1, (c.amount / data.categories[0].amount) * 100)}%"
										style:background-color={accountColorCss(c.color)}
									></span>
								</span>
							</button>
							{#if c.children.length}
								<ul class="-mt-1 pb-1.5 text-[13px] text-label-2">
									{#each c.children as child (child.id)}
										<li>
											<button
												type="button"
												class="flex w-full px-4 py-1 text-left active:bg-fill"
												onclick={() => openCategory(child.id, `${c.name} › ${child.name}`)}
												data-drill-category={child.id}
											>
												<span class="flex-1 truncate text-accent">{child.name}</span><span
													class="tabular"
												>
													{formatEuro(child.amount)}
												</span>
											</button>
										</li>
									{/each}
								</ul>
							{/if}
						</li>
					{/each}
				</ul>
			{:else}
				<p class="rounded-[var(--radius-row)] bg-card px-4 py-3 text-[15px] text-label-2">
					Keine Ausgaben in diesem Zeitraum.
				</p>
			{/if}
			<p class="mt-1.5 px-4 text-[13px] text-label-2">
				Echte und vorläufige Buchungen; Umbuchungen zwischen eigenen Konten zählen nicht. Tippe eine
				Kategorie für ihre Buchungen.
			</p>
		</section>
	{:else if data.payees}
		<PayeeReport
			rows={data.payees.rows}
			period={data.payees.period}
			sort={data.payees.sort}
			presets={data.payees.presets}
			accounts={data.accounts.chosen}
			query={q}
			result={form}
		/>
	{:else if data.inOut}
		{@const income = data.inOut.reduce((s, m) => s + m.income, 0)}
		{@const expenses = data.inOut.reduce((s, m) => s + m.expenses, 0)}
		{@const rate = savingsRate(income, expenses)}
		<section class="mb-6 rounded-[var(--radius-card)] bg-card p-5" aria-label="Letzte 12 Monate">
			<p class="text-[13px] text-label-2">Letzte 12 Monate</p>
			<dl class="mt-2 grid grid-cols-3 gap-3">
				<div>
					<dt class="text-[13px] text-label-2">Einnahmen</dt>
					<dd class="text-income tabular">{formatEuro(income)}</dd>
				</div>
				<div>
					<dt class="text-[13px] text-label-2">Ausgaben</dt>
					<dd class="tabular">{formatEuro(expenses)}</dd>
				</div>
				<div>
					<dt class="text-[13px] text-label-2">Übrig</dt>
					<dd class="tabular" aria-label="Übrig">{rate === null ? '–' : percent(rate)}</dd>
				</div>
			</dl>
		</section>
		<BarChart
			label="Einnahmen und Ausgaben je Monat"
			labels={data.inOut.map((m) => short(m.month))}
			series={[
				{ name: 'Einnahmen', values: data.inOut.map((m) => m.income), color: '--kp-green' },
				{ name: 'Ausgaben', values: data.inOut.map((m) => m.expenses), color: '--kp-red' }
			]}
		/>
		<ul
			class="mt-6 mb-8 divide-y-[0.5px] divide-separator overflow-hidden rounded-[var(--radius-row)] bg-card"
			aria-label="Monate"
		>
			{#each [...data.inOut].reverse() as m (m.month)}
				<li>
					<button
						type="button"
						class="flex min-h-11 w-full items-center gap-3 px-4 py-2 text-left active:bg-fill"
						onclick={() => openMonth(m.month)}
						data-drill-month={m.month}
					>
						<span class="min-w-0 flex-1 truncate text-accent">{monthLabel(m.month)}</span>
						{#if m.income || m.expenses}
							<span class="flex shrink-0 flex-col items-end sm:flex-row sm:gap-3">
								<span class="text-income tabular sm:w-28 sm:text-right">
									+{formatEuro(m.income)}
								</span>
								<span class="tabular sm:w-28 sm:text-right">−{formatEuro(m.expenses)}</span>
							</span>
						{:else}
							<span class="shrink-0 text-[15px] text-label-2">keine Buchungen</span>
						{/if}
					</button>
				</li>
			{/each}
		</ul>
		<p class="-mt-6 mb-8 px-4 text-[13px] text-label-2">Tippe einen Monat für seine Buchungen.</p>
	{:else if data.fixed}
		{@const now = data.fixed.find((m) => m.month === data.current)}
		<section class="mb-6 rounded-[var(--radius-card)] bg-card p-5" aria-label="Fixkosten">
			<p class="text-[13px] text-label-2">Fixkosten im {monthLabel(data.current)}</p>
			<p class="text-[28px] font-bold tabular" aria-label="Fixkosten im Monat">
				{formatEuro(now?.amount ?? 0)}
			</p>
			<p class="text-[13px] text-label-2">
				Regelmäßige Ausgaben, auf den Monat umgerechnet (Jahresbeiträge ÷ 12).
			</p>
		</section>
		<BarChart
			label="Fixkosten je Monat"
			labels={data.fixed.map((m) => short(m.month))}
			series={[
				{ name: 'Fixkosten', values: data.fixed.map((m) => m.amount), color: '--kp-accent' }
			]}
			highlight={data.fixed.findIndex((m) => m.month === data.current)}
		/>
		{#if data.byCategory.length}
			<section class="mt-6 mb-8" aria-label="Nach Kategorie">
				<h2 class="mb-1.5 px-4 text-[13px] text-label-2 uppercase">Nach Kategorie</h2>
				<ul
					class="divide-y-[0.5px] divide-separator overflow-hidden rounded-[var(--radius-row)] bg-card"
				>
					{#each data.byCategory as c (c.name)}
						<li>
							<button
								type="button"
								class="flex min-h-11 w-full items-center gap-3 px-4 py-2 text-left active:bg-fill"
								onclick={() => (drill = { title: `Fixkosten: ${c.name}`, items: c.items })}
								data-drill-category={c.id ?? NO_CATEGORY}
							>
								<span class="flex-1 truncate text-accent">{c.name}</span><span class="tabular">
									{formatEuro(c.amount)}
								</span>
							</button>
						</li>
					{/each}
				</ul>
				<p class="mt-1.5 px-4 text-[13px] text-label-2">
					Tippe eine Kategorie für ihre Dauerposten.
				</p>
			</section>
		{/if}
	{:else if data.comparison && data.periods && data.totals && data.compareYear}
		{@const y = data.compareYear}
		{@const t = data.totals}
		<nav aria-label="Jahr" class="mb-4 grid grid-cols-[1fr_auto_1fr] items-center gap-3">
			<a
				href={resolve(`auswertungen?${q({ ansicht: 'vergleich', jahr: y - 1 })}`)}
				class="flex min-h-11 items-center justify-self-start px-1 text-accent tabular"
				aria-label="Vorjahr"
			>
				‹ {y - 1}
			</a>
			<span class="text-center text-[17px] font-semibold tabular">{y} gegen {y - 1}</span>
			{#if y < (data.currentYear ?? y)}
				<a
					href={resolve(`auswertungen?${q({ ansicht: 'vergleich', jahr: y + 1 })}`)}
					class="flex min-h-11 items-center justify-self-end px-1 text-accent tabular"
					aria-label="Folgejahr"
				>
					{y + 1} ›
				</a>
			{:else}<span></span>{/if}
		</nav>
		<section class="mb-6 rounded-[var(--radius-card)] bg-card p-5" aria-label="Summen im Vergleich">
			<p class="text-[13px] text-label-2">
				{data.periods.partial
					? `1.1. bis ${formatDay(data.periods.now.to)} gegen den gleichen Zeitraum ${y - 1}`
					: `Ganzes Jahr ${y} gegen ${y - 1}`}
			</p>
			<dl class="mt-2 grid grid-cols-2 gap-3">
				<div>
					<dt class="text-[13px] text-label-2">Ausgaben</dt>
					<dd class="tabular" aria-label="Ausgaben im Vergleich">
						{formatEuro(t.now.expenses)}
						<span
							class={[
								'block text-[13px]',
								t.now.expenses > t.before.expenses
									? 'text-danger'
									: t.now.expenses < t.before.expenses
										? 'text-income'
										: 'text-label-2'
							]}
						>
							{t.now.expenses === t.before.expenses
								? 'gleich'
								: `${t.now.expenses > t.before.expenses ? '+' : '−'}${formatEuro(
										Math.abs(t.now.expenses - t.before.expenses)
									)}`}
						</span>
						<span class="block text-[13px] text-label-2">
							vorher {formatEuro(t.before.expenses)}
						</span>
					</dd>
				</div>
				<div>
					<dt class="text-[13px] text-label-2">Einnahmen</dt>
					<dd class="tabular">
						{formatEuro(t.now.income)}
						<span class="block text-[13px] text-label-2">vorher {formatEuro(t.before.income)}</span>
					</dd>
				</div>
			</dl>
		</section>
		<section class="mb-8" aria-label="Vergleich je Kategorie">
			<h2 class="mb-1.5 flex px-4 text-[13px] text-label-2 uppercase">
				<span class="flex-1">Je Kategorie</span><span class="tabular">{y}</span>
			</h2>
			{#if data.comparison.length}
				<ul
					class="divide-y-[0.5px] divide-separator overflow-hidden rounded-[var(--radius-row)] bg-card"
				>
					{#each data.comparison as r (r.id ?? 'none')}
						{@const periods = data.periods}
						<li aria-label={r.name}>
							<button
								type="button"
								class="block w-full px-4 py-2.5 text-left active:bg-fill"
								onclick={() =>
									(drill = categoryDrill(r.id, r.name, [
										{ label: String(y), ...periods.now },
										{ label: String(y - 1), ...periods.before }
									]))}
								data-drill-category={r.id ?? NO_CATEGORY}
							>
								<span class="flex items-baseline gap-2">
									<span
										class="size-2.5 shrink-0 self-center rounded-full"
										style:background-color={accountColorCss(r.color)}
									></span>
									<span class="min-w-0 flex-1 truncate text-accent">{r.name}</span>
									<span class="shrink-0 tabular">{formatEuro(r.now)}</span>
								</span>
								<span class="flex items-baseline gap-2 pl-[1.125rem] text-[13px] tabular">
									<span class="min-w-0 flex-1 truncate text-label-2">
										{y - 1}: {formatEuro(r.before)}
									</span>
									<span
										class={[
											'shrink-0',
											r.diff > 0 ? 'text-danger' : r.diff < 0 ? 'text-income' : 'text-label-2'
										]}
									>
										{r.diff === 0
											? 'gleich'
											: `${r.diff > 0 ? '+' : '−'}${formatEuro(Math.abs(r.diff))}${r.ratio !== null ? ` (${percent(r.ratio)})` : ''}`}
									</span>
								</span>
							</button>
						</li>
					{/each}
				</ul>
			{:else}
				<p class="rounded-[var(--radius-row)] bg-card px-4 py-3 text-[15px] text-label-2">
					Keine Ausgaben in beiden Zeiträumen.
				</p>
			{/if}
			<p class="mt-1.5 px-4 text-[13px] text-label-2">
				Mehr ausgegeben ist rot, weniger grün. Tippe eine Kategorie für ihre Buchungen in beiden
				Zeiträumen.
			</p>
		</section>
	{:else if data.metrics}
		{@const m = data.metrics}
		<section class="mb-6 grid grid-cols-2 gap-3" aria-label="Kennzahlen">
			<div class="rounded-[var(--radius-card)] bg-card p-4">
				<p class="text-[13px] text-label-2">Fixkostenquote</p>
				<p class="text-[28px] font-bold tabular" aria-label="Fixkostenquote">
					{m.fixedRatio === null ? '–' : pct(m.fixedRatio)}
				</p>
				<p class="text-[13px] text-label-2 tabular">
					{formatEuro(m.fixedCosts)} von {formatEuro(m.regularIncome)} im Monat
				</p>
			</div>
			<div class="rounded-[var(--radius-card)] bg-card p-4">
				<p class="text-[13px] text-label-2">Sparquote</p>
				<p class="text-[28px] font-bold tabular" aria-label="Sparquote">
					{m.savingsRate === null ? '–' : pct(m.savingsRate)}
				</p>
				<p class="text-[13px] text-label-2 tabular">
					{formatEuro(m.saved)} von {formatEuro(m.income)} in 12 Monaten
				</p>
			</div>
		</section>
		<p class="mb-6 px-4 text-[13px] text-label-2">
			Fixkostenquote: regelmäßige Ausgaben ÷ regelmäßige Einnahmen der Dauerposten (je Monat).
			Sparquote: was netto auf Sparbücher umgebucht wurde ÷ Einnahmen der Girokonten. Alle Konten,
			die du siehst.
		</p>
		<h2 class="mb-1.5 px-4 text-[13px] text-label-2 uppercase">
			Auf Sparbücher umgebucht je Monat
		</h2>
		<BarChart
			label="Sparquote je Monat"
			labels={m.months.map((x) => short(x.month))}
			series={[{ name: 'Gespart', values: m.months.map((x) => x.saved), color: '--kp-green' }]}
		/>
		<section class="mt-6 mb-8" aria-label="Preissteigerung">
			<h2 class="mb-1.5 flex px-4 text-[13px] text-label-2 uppercase">
				<span class="flex-1">Preissteigerung je Vertrag</span>
				<span class="tabular" aria-label="Durchschnittliche Preissteigerung">
					{m.averageIncrease === null ? '' : `Ø ${percent(m.averageIncrease)} / Jahr`}
				</span>
			</h2>
			{#if m.increases.length}
				<ul
					class="divide-y-[0.5px] divide-separator overflow-hidden rounded-[var(--radius-row)] bg-card"
				>
					{#each m.increases as p (p.id)}
						<li>
							<a
								href={resolve(`dauerposten/${p.id}`)}
								class="flex min-h-11 items-center gap-3 px-4 py-2 active:bg-fill"
							>
								<span class="min-w-0 flex-1 truncate">{p.name}</span>
								<span
									class={[
										'shrink-0 tabular',
										(p.perYear ?? p.change) > 0 ? 'text-danger' : 'text-income'
									]}
								>
									{p.perYear !== null ? `${percent(p.perYear)} / Jahr` : percent(p.change)}
								</span>
								<ChevronRight class="size-5 shrink-0 text-label-3" strokeWidth={2.5} />
							</a>
						</li>
					{/each}
				</ul>
			{:else}
				<p class="rounded-[var(--radius-row)] bg-card px-4 py-3 text-[15px] text-label-2">
					Noch keine Preisänderungen bei Ausgaben.
				</p>
			{/if}
		</section>
	{:else if data.prices}
		<section class="mb-8" aria-label="Preisverlauf">
			<h2 class="mb-1.5 px-4 text-[13px] text-label-2 uppercase">Preisänderungen</h2>
			{#if data.prices.length}
				<ul
					class="divide-y-[0.5px] divide-separator overflow-hidden rounded-[var(--radius-row)] bg-card"
				>
					{#each data.prices as p (p.id)}
						<li>
							<a
								href={resolve(`dauerposten/${p.id}`)}
								class="flex min-h-14 items-center gap-3 px-4 py-2 active:bg-fill"
							>
								<span class="min-w-0 flex-1">
									<span class="block truncate text-[17px]">{p.name}</span>
									<span class="block truncate text-[15px] tabular">
										{formatEuro(p.first.amount)} → {formatEuro(p.current.amount)}
									</span>
									<span class="block truncate text-[13px] text-label-2 tabular">
										{formatDay(p.first.validFrom)} → {formatDay(p.current.validFrom)}
									</span>
								</span>
								<span class="shrink-0 text-right">
									<span class={['block tabular', p.change > 0 ? 'text-danger' : 'text-income']}>
										{percent(p.change)}
									</span>
									{#if p.perYear !== null}<span class="block text-[13px] text-label-2 tabular">
											{percent(p.perYear)} / Jahr
										</span>{/if}
								</span>
								<ChevronRight class="size-5 shrink-0 text-label-3" strokeWidth={2.5} />
							</a>
						</li>
					{/each}
				</ul>
			{:else}
				<p class="rounded-[var(--radius-row)] bg-card px-4 py-3 text-[15px] text-label-2">
					Noch keine Preisänderungen bei Dauerposten.
				</p>
			{/if}
			<p class="mt-1.5 px-4 text-[13px] text-label-2">
				Aus dem Betragsverlauf der Dauerposten; der Verlauf je Posten steht an seiner Seite.
			</p>
		</section>
	{:else if data.calendar}
		<nav aria-label="Jahr" class="mb-4 grid grid-cols-[1fr_auto_1fr] items-center gap-3">
			<a
				href={resolve(`auswertungen?${q({ ansicht: 'kalender', jahr: data.year - 1 })}`)}
				class="flex min-h-11 items-center justify-self-start px-1 text-accent tabular"
				aria-label="Vorjahr"
			>
				‹ {data.year - 1}
			</a>
			<span class="text-center text-[17px] font-semibold tabular">{data.year}</span>
			<a
				href={resolve(`auswertungen?${q({ ansicht: 'kalender', jahr: data.year + 1 })}`)}
				class="flex min-h-11 items-center justify-self-end px-1 text-accent tabular"
				aria-label="Folgejahr"
			>
				{data.year + 1} ›
			</a>
		</nav>
		{@const maxMonth = Math.max(1, ...data.calendar.map((m) => m.expenses))}
		<ul
			class="kp-span mb-6 grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6"
			aria-label="Monate {data.year}"
		>
			{#each data.calendar as m (m.month)}
				<li>
					<a
						href={resolve(
							`auswertungen?${q({ ansicht: 'kalender', jahr: data.year, monat: m.month })}`
						)}
						aria-current={data.month === m.month ? 'true' : undefined}
						aria-label="{monthLabel(m.month)}: {formatEuro(m.expenses)}"
						class={[
							'block rounded-[var(--radius-row)] bg-card p-3 active:opacity-70',
							data.month === m.month && 'ring-2 ring-accent'
						]}
					>
						<span class="block text-[13px] text-label-2">{monthName(m.month)}</span>
						<span class="block text-[17px] font-semibold tabular">{formatEuro(m.expenses)}</span>
						<span class="mt-1 block h-1.5 overflow-hidden rounded-full bg-fill">
							<span
								class="block h-full rounded-full bg-[#ff9500]"
								style:width="{(m.expenses / maxMonth) * 100}%"
							></span>
						</span>
						{#each m.top as t (t.id + t.date)}
							<span class="mt-1 flex gap-1.5 text-[12px] text-label-2">
								<span class="min-w-0 flex-1 truncate">{t.name}</span>
								<span class="shrink-0 tabular">{formatEuro(t.amount)}</span>
							</span>
						{/each}
					</a>
				</li>
			{/each}
		</ul>
		<p class="mb-6 px-4 text-[13px] text-label-2">
			Fällige Zahlungen der Dauerposten je Monat. Tippe einen Monat für die Tagesansicht.
		</p>

		{#if data.month && data.heat}
			{@const days = data.heat}
			<section class="mb-8" aria-label="Tage im {monthLabel(data.month)}">
				<h2 class="mb-1.5 px-4 text-[13px] text-label-2 uppercase">{monthLabel(data.month)}</h2>
				<div class="rounded-[var(--radius-row)] bg-card p-3">
					<div class="grid grid-cols-7 gap-1 text-center text-[12px] text-label-2">
						{#each ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'] as d (d)}<span>{d}</span>{/each}
					</div>
					<div class="mt-1 grid grid-cols-7 gap-1">
						{#each Array.from({ length: offset }, (_, i) => i) as i (i)}<span></span>{/each}
						{#each days as d (d.date)}
							<button
								type="button"
								onclick={() => (selectedDay = selectedDay === d.date ? null : d.date)}
								aria-label="{formatDay(d.date)}: {formatEuro(d.amount)}{d.planned
									? ' geplant'
									: ''}"
								aria-pressed={selectedDay === d.date}
								class={[
									'aspect-square rounded-md text-[13px] tabular',
									HEAT[heatLevel(d.amount, maxHeat)],
									d.planned && 'border border-dashed border-label-3',
									selectedDay === d.date && 'ring-2 ring-accent'
								]}
							>
								{Number(d.date.slice(8))}
							</button>
						{/each}
					</div>
					<p class="mt-2 text-[12px] text-label-2">
						Dunkler = mehr ausgegeben; gestrichelt = geplant (Dauerposten).
					</p>
				</div>
				{#if selectedDay}
					{@const day = days.find((d) => d.date === selectedDay)}
					{#if day}
						<ul
							class="mt-3 divide-y-[0.5px] divide-separator overflow-hidden rounded-[var(--radius-row)] bg-card"
							aria-label="Ausgaben am {formatDay(day.date)}"
						>
							{#each day.entries as e, i (i)}
								<li class="flex min-h-11 items-center gap-3 px-4 py-2">
									<span class="flex-1 truncate">{e.label}</span><span class="tabular">
										{formatEuro(e.amount)}
									</span>
								</li>
							{:else}
								<li class="px-4 py-3 text-[15px] text-label-2">
									Keine Ausgaben am {formatDay(day.date)}.
								</li>
							{/each}
						</ul>
					{/if}
				{/if}
			</section>
		{/if}
	{/if}
	<ReportDrill bind:drill />
</Page>
