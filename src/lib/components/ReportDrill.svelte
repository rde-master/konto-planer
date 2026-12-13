<script lang="ts">
	import { bookingCard } from '#lib/booking-card.js';
	import { hoverCard } from '#lib/hover.js';
	import { resolve } from '$app/paths';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import Sheet from '#lib/components/Sheet.svelte';
	import { formatEuro } from '#lib/money.js';
	import { formatDay } from '#lib/dates.js';
	import type { Drill, DrillResult } from '#lib/report-drill.js';

	/** Sheet with the bookings behind a figure of the reports; `drill = null` closes it. */
	let { drill = $bindable(null) }: { drill: Drill | null } = $props();

	let open = $state(false);
	let results = $state<(DrillResult | 'error' | null | undefined)[]>([]);

	$effect(() => {
		const current = drill;
		open = current !== null;
		const sections = current?.sections ?? [];
		results = sections.map(() => null);
		let stale = false;
		async function load(query: string, i: number) {
			try {
				const res = await fetch(`${resolve('api/auswertungen')}?${query}`);
				const body = res.ok ? ((await res.json()) as DrillResult) : 'error';
				if (!stale) results[i] = body;
			} catch {
				if (!stale) results[i] = 'error';
			}
		}
		sections.forEach((s, i) => void load(s.query, i));
		return () => {
			stale = true;
		};
	});

	$effect(() => {
		if (!open) drill = null;
	});

	/** Signed euro amount: "+12,00 €", "−870,00 €". */
	function signed(amount: number) {
		return `${amount > 0 ? '+' : amount < 0 ? '−' : ''}${formatEuro(Math.abs(amount))}`;
	}
</script>

<Sheet bind:open title={drill?.title ?? ''} closeLabel="Fertig" large>
	<div class="px-4" data-report-drill>
		{#if drill?.items}
			<ul
				class="divide-y-[0.5px] divide-separator overflow-hidden rounded-[var(--radius-row)] bg-card"
				aria-label="Dauerposten"
			>
				{#each drill.items as item (item.id)}
					<li>
						<a
							href={resolve(`dauerposten/${item.id}`)}
							class="flex min-h-11 items-center gap-3 px-4 py-2.5 active:bg-fill"
						>
							<span class="min-w-0 flex-1 truncate text-[17px]">{item.name}</span>
							<span class="shrink-0 tabular">{formatEuro(item.amount)}</span>
							<ChevronRight class="size-5 shrink-0 text-label-3" strokeWidth={2.5} />
						</a>
					</li>
				{/each}
			</ul>
			<p class="mt-1.5 px-4 text-[13px] text-label-2">
				Dauerposten, auf den Monat umgerechnet (Jahresbeiträge ÷ 12).
			</p>
		{/if}
		{#each drill?.sections ?? [] as section, i (section.query)}
			{@const result = results[i]}
			<section class="mb-6" aria-label={section.label ?? 'Buchungen'}>
				<h3 class="mb-1.5 flex px-4 text-[13px] text-label-2 uppercase">
					<span class="flex-1">{section.label ?? 'Buchungen'}</span>
					{#if result && result !== 'error'}
						<span class="tabular" data-drill-total>{signed(result.total)}</span>
					{/if}
				</h3>
				{#if !result}
					<!-- Also right after opening, before the request starts. -->
					<p class="rounded-[var(--radius-row)] bg-card px-4 py-3 text-[15px] text-label-2">
						Lädt …
					</p>
				{:else if result === 'error'}
					<p class="rounded-[var(--radius-row)] bg-card px-4 py-3 text-[15px] text-danger">
						Die Buchungen ließen sich nicht laden.
					</p>
				{:else if result.entries.length}
					<ul
						class="divide-y-[0.5px] divide-separator overflow-hidden rounded-[var(--radius-row)] bg-card"
					>
						{#each result.entries as e (e.id)}
							<li
								use:hoverCard={() =>
									bookingCard(
										{
											bookingDate: e.date,
											amount: e.amount,
											accountName: e.account,
											extra:
												e.whole !== null ? [{ label: 'Ganze Buchung', value: signed(e.whole) }] : []
										},
										e.title,
										false
									)}
							>
								<a
									href={resolve(`buchungen/${e.id}`)}
									class="flex min-h-11 items-center gap-3 px-4 py-2 active:bg-fill"
									data-drill-booking
								>
									<span class="min-w-0 flex-1">
										<span class="block truncate text-[17px]">{e.title}</span>
										<span class="block truncate text-[13px] text-label-2 tabular">
											{formatDay(e.date)} · {e.account}{e.whole !== null
												? ` · Teil von ${formatEuro(Math.abs(e.whole))}`
												: ''}
										</span>
									</span>
									<span class={['shrink-0 tabular', e.amount > 0 && 'text-income']}>
										{signed(e.amount)}
									</span>
									<ChevronRight class="size-5 shrink-0 text-label-3" strokeWidth={2.5} />
								</a>
							</li>
						{/each}
					</ul>
					{#if result.more}
						<p class="mt-1.5 px-4 text-[13px] text-label-2">
							… und {result.more} weitere.
						</p>
					{/if}
				{:else}
					<p class="rounded-[var(--radius-row)] bg-card px-4 py-3 text-[15px] text-label-2">
						Keine Buchungen.
					</p>
				{/if}
			</section>
		{/each}
		{#if drill?.link}
			<a
				href={resolve(`buchungen?${drill.link}`)}
				class="flex min-h-11 items-center gap-3 rounded-[var(--radius-row)] bg-card px-4 py-2.5 text-accent active:bg-fill"
			>
				<span class="flex-1 text-[17px]">In der Buchungsliste öffnen</span>
				<ChevronRight class="size-5 shrink-0 text-label-3" strokeWidth={2.5} />
			</a>
		{/if}
	</div>
</Sheet>
