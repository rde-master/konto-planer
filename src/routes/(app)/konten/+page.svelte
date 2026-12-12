<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import Plus from '@lucide/svelte/icons/plus';
	import Landmark from '@lucide/svelte/icons/landmark';
	import PiggyBank from '@lucide/svelte/icons/piggy-bank';
	import CreditCard from '@lucide/svelte/icons/credit-card';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import Page from '#lib/components/Page.svelte';
	import Sheet from '#lib/components/Sheet.svelte';
	import AccountFields from '#lib/components/AccountFields.svelte';
	import { takeFab } from '#lib/fab.svelte.js';
	import { accountColorCss } from '#lib/colors.js';
	import { formatEuro } from '#lib/money.js';
	import { shortIban } from '#lib/iban.js';
	import { formatDay, todayBerlin } from '#lib/dates.js';
	import { ACCOUNT_TYPE_LABELS } from '#lib/account-types.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	let createOpen = $state(false);
	let pending = $state(false);
	let formKey = $state(0);

	function openCreate() {
		formKey++;
		createOpen = true;
	}
	// Phones: the round plus at the bottom opens this page's form – one plus, not two.
	$effect(() => (data.isAdmin ? takeFab('Konto anlegen', openCreate) : undefined));

	const active = $derived(data.accounts.filter((a) => !a.archivedAt));
	const giroAccounts = $derived(
		active.filter((a) => a.type === 'giro').map((a) => ({ value: a.id, label: a.name }))
	);
	const groups = $derived([
		{ title: 'Girokonten', items: active.filter((a) => a.type === 'giro') },
		{ title: 'Sparbücher', items: active.filter((a) => a.type === 'sparbuch') },
		{ title: 'Kreditkarten', items: active.filter((a) => a.type === 'kreditkarte') },
		{ title: 'Archiviert', items: data.accounts.filter((a) => a.archivedAt) }
	]);

	function accountType(t: string): 'giro' | 'sparbuch' | 'kreditkarte' {
		return t === 'sparbuch' || t === 'kreditkarte' ? t : 'giro';
	}

	const emptyValues = () => ({
		name: '',
		type: 'giro' as const,
		color: 'blue',
		iban: '',
		openingBalance: '',
		openingDate: todayBerlin(),
		overdraftLimit: '',
		buffer: '',
		settlementAccountId: '',
		statementDay: '',
		debitDay: ''
	});
	const formValues = $derived(
		form && 'input' in form && form.input
			? {
					...form.input,
					type: accountType(form.input.type)
				}
			: emptyValues()
	);
	const formErrors = $derived(form && 'errors' in form ? form.errors : undefined);
</script>

<Page title="Konten">
	{#snippet actions()}
		{#if data.isAdmin}
			<button
				type="button"
				aria-label="Konto anlegen"
				onclick={openCreate}
				class="hidden size-11 place-items-center rounded-full text-accent glass active:opacity-60 md:grid"
			>
				<Plus class="size-6" strokeWidth={2.2} />
			</button>
		{/if}
	{/snippet}

	{#if form && 'created' in form}
		<p role="status" class="mb-4 rounded-[var(--radius-row)] bg-card px-4 py-3 text-[15px]">
			Konto „{form.created}“ wurde angelegt.
		</p>
	{/if}

	{#if data.accounts.length === 0}
		<div class="rounded-[var(--radius-card)] bg-card px-6 py-12 text-center">
			<p class="text-[17px] font-semibold">Noch keine Konten</p>
			<p class="mt-1 text-[15px] text-label-2">
				{data.isAdmin
					? 'Lege mit „+“ dein erstes Konto an.'
					: 'Dir wurde noch kein Konto freigegeben. Frag den Admin.'}
			</p>
		</div>
	{/if}

	{#each groups as group (group.title)}
		{#if group.items.length}
			<section class="mb-8">
				<h2 class="mb-1.5 px-4 text-[13px] text-label-2 uppercase">{group.title}</h2>
				<ul
					class="divide-y-[0.5px] divide-separator overflow-hidden rounded-[var(--radius-row)] bg-card"
				>
					{#each group.items as account (account.id)}
						{@const Icon =
							account.type === 'giro'
								? Landmark
								: account.type === 'kreditkarte'
									? CreditCard
									: PiggyBank}
						{@const meta = [
							account.iban ? shortIban(account.iban) : null,
							account.asOf && !account.archivedAt
								? `Stand vom ${formatDay(account.asOf.date)}`
								: null,
							account.level === 'view' ? 'Nur ansehen' : null
						]
							.filter(Boolean)
							.join(' · ')}
						<li>
							<a
								href={resolve(`konten/${account.id}`)}
								class={[
									'flex min-h-16 items-center gap-3 px-4 py-2.5 active:bg-fill',
									account.archivedAt && 'opacity-60'
								]}
							>
								<span
									class="grid size-10 shrink-0 place-items-center rounded-full text-white"
									style:background-color={accountColorCss(account.color)}
								>
									<Icon class="size-5" strokeWidth={2.2} />
								</span>
								<span class="min-w-0 flex-1">
									<!-- A long name pushes the balance to the next line instead of being cut off. -->
									<span class="flex flex-wrap items-baseline justify-between gap-x-3">
										<span class="min-w-0 text-[17px] break-words">{account.name}</span>
										<span
											class={[
												'ml-auto shrink-0 text-[17px] tabular',
												account.balance < 0 && 'text-danger'
											]}
										>
											{formatEuro(account.balance)}
										</span>
									</span>
									{#if account.available !== null}
										<span
											class={[
												'block text-[13px] tabular',
												account.available < 0 ? 'text-danger' : 'text-label-2'
											]}
										>
											verfügbar {formatEuro(account.available)}
										</span>
									{/if}
									{#if meta || account.available === null}
										<span class="block text-[13px] text-label-2">
											{meta || ACCOUNT_TYPE_LABELS[account.type]}
										</span>
									{/if}
								</span>
								<ChevronRight class="size-5 shrink-0 text-label-3" strokeWidth={2.5} />
							</a>
						</li>
					{/each}
				</ul>
			</section>
		{/if}
	{/each}
</Page>

{#if data.isAdmin}
	<Sheet
		bind:open={createOpen}
		title="Neues Konto"
		confirmLabel="Anlegen"
		formId="create-account"
		confirmDisabled={pending}
	>
		<form
			id="create-account"
			method="POST"
			action="?/create"
			use:enhance={() => {
				pending = true;
				return async ({ result, update }) => {
					pending = false;
					if (result.type === 'success') createOpen = false;
					await update({ reset: false });
				};
			}}
		>
			{#key formKey}
				<AccountFields values={formValues} errors={formErrors} typeEditable {giroAccounts} />
			{/key}
		</form>
	</Sheet>
{/if}
