<script lang="ts">
	import { enhance } from '$app/forms';
	import KeyRound from '@lucide/svelte/icons/key-round';
	import Users from '@lucide/svelte/icons/users';
	import ScrollText from '@lucide/svelte/icons/scroll-text';
	import Zap from '@lucide/svelte/icons/zap';
	import CalendarDays from '@lucide/svelte/icons/calendar-days';
	import Sparkles from '@lucide/svelte/icons/sparkles';
	import Blocks from '@lucide/svelte/icons/blocks';
	import Activity from '@lucide/svelte/icons/activity';
	import Bell from '@lucide/svelte/icons/bell';
	import BellRing from '@lucide/svelte/icons/bell-ring';
	import Page from '#lib/components/Page.svelte';
	import ListGroup from '#lib/components/ListGroup.svelte';
	import ListRow from '#lib/components/ListRow.svelte';
	import LogoutButton from '#lib/components/LogoutButton.svelte';
	import Sheet from '#lib/components/Sheet.svelte';
	import FormField from '#lib/components/FormField.svelte';
	import { THEMES, parseTheme, type Theme } from '#lib/theme.js';
	import { SETTINGS_SECTIONS } from '#lib/navigation.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const LABELS: Record<Theme, string> = { system: 'System', light: 'Hell', dark: 'Dunkel' };
	// Optimistic local value so the switch reacts immediately; follows the server value otherwise.
	let selected = $derived<Theme>(data.theme);

	let passwordOpen = $state(false);
	let passwordSaved = $state(false);
	let pending = $state(false);
	let contractsPending = $state(false);
	const contractErrors = $derived(
		form?.action === 'contracts' && 'errors' in form ? form.errors : undefined
	);
	const contractsSaved = $derived(form?.action === 'contracts' && 'success' in form);
	const sorting = SETTINGS_SECTIONS.filter((s) => s.path === 'kategorien' || s.path === 'tags');
	const iphone = SETTINGS_SECTIONS.filter((s) => !sorting.includes(s));
	const pwErrors = $derived(
		form?.action === 'password' && 'errors' in form ? form.errors : undefined
	);
</script>

<Page title="Einstellungen">
	<section class="mb-8">
		<h2 class="mb-1.5 px-4 text-[13px] text-label-2 uppercase">Erscheinungsbild</h2>
		<form
			method="POST"
			action="?/theme"
			use:enhance={({ formData }) => {
				selected = parseTheme(formData.get('theme') as string | null);
				document.documentElement.dataset.theme = selected;
				return async ({ update }) => update({ reset: false, invalidateAll: false });
			}}
		>
			<div
				role="radiogroup"
				aria-label="Erscheinungsbild"
				class="grid grid-cols-3 gap-0.5 rounded-[10px] bg-fill p-0.5"
			>
				{#each THEMES as theme (theme)}
					<button
						type="submit"
						name="theme"
						value={theme}
						role="radio"
						aria-checked={selected === theme}
						class={[
							'min-h-9 rounded-[8px] text-[15px] font-medium transition-colors',
							selected === theme ? 'bg-segment shadow-sm' : 'text-label'
						]}
					>
						{LABELS[theme]}
					</button>
				{/each}
			</div>
		</form>
		<p class="mt-1.5 px-4 text-[13px] text-label-2">„System“ folgt der Einstellung des Geräts.</p>
	</section>

	<ListGroup
		header="Angemeldet als"
		footer={passwordSaved ? 'Passwort geändert. Andere Geräte wurden abgemeldet.' : undefined}
	>
		<ListRow label="Name" value={data.user.name} />
		<ListRow label="Benutzername" value={data.user.username} />
		<ListRow label="Rolle" value={data.user.role === 'admin' ? 'Admin' : 'Benutzer'} />
		<ListRow
			label="Passwort ändern"
			icon={KeyRound}
			iconColor="bg-[#8e8e93]"
			onclick={() => {
				passwordSaved = false;
				passwordOpen = true;
			}}
		/>
	</ListGroup>

	<ListGroup header="Ordnen" footer="Kategorien und Tags gelten für alle Benutzer.">
		{#each sorting as item (item.path)}
			<ListRow label={item.label} href={item.path} icon={item.icon} iconColor={item.color} />
		{/each}
	</ListGroup>

	<ListGroup
		header="Schnellerfassung"
		footer="Häufige Buchungen mit einem Tipp ausfüllen – eigene und gemeinsame."
	>
		<ListRow label="Vorlagen" href="einstellungen/vorlagen" icon={Zap} iconColor="bg-[#5856d6]" />
	</ListGroup>

	<ListGroup header="iPhone" footer="Widgets mit Scriptable und Buchen per Kurzbefehl.">
		{#each iphone as item (item.path)}
			<ListRow label={item.label} href={item.path} icon={item.icon} iconColor={item.color} />
		{/each}
	</ListGroup>

	<ListGroup
		header="Mitteilungen und Verbindungen"
		footer="E-Mail, Push und Home Assistant, Termine im Kalender und Zugänge für andere Programme."
	>
		<ListRow
			label="Meine Benachrichtigungen"
			href="einstellungen/meine-benachrichtigungen"
			icon={Bell}
			iconColor="bg-[#ff3b30]"
		/>
		<ListRow
			label="Kalender-Abo"
			href="einstellungen/kalender"
			icon={CalendarDays}
			iconColor="bg-[#ff9500]"
		/>
		<ListRow
			label="API-Zugänge"
			href="einstellungen/api"
			icon={KeyRound}
			iconColor="bg-[#34c759]"
		/>
	</ListGroup>

	{#if data.user.role === 'admin'}
		<ListGroup header="Verwaltung">
			<ListRow label="Benutzer" href="einstellungen/benutzer" icon={Users} />
			<ListRow
				label="Benachrichtigungen"
				href="einstellungen/benachrichtigungen"
				icon={BellRing}
				iconColor="bg-[#ff9500]"
			/>
			<ListRow
				label="Protokoll"
				href="einstellungen/protokoll"
				icon={ScrollText}
				iconColor="bg-[#ff9500]"
			/>
			<ListRow
				label="Systemstatus"
				href="einstellungen/system"
				icon={Activity}
				iconColor="bg-[#8e8e93]"
			/>
		</ListGroup>

		<section class="mb-8">
			<h2 class="mb-1.5 px-4 text-[13px] text-label-2 uppercase">Kündbare Verträge</h2>
			<form
				method="POST"
				action="?/contracts"
				use:enhance={() => {
					contractsPending = true;
					return async ({ update }) => {
						await update({ reset: false });
						contractsPending = false;
					};
				}}
			>
				<ul
					class="divide-y-[0.5px] divide-separator overflow-hidden rounded-[var(--radius-row)] bg-card"
				>
					<FormField
						label="Standard-Vorlauf in Tagen"
						name="defaultLeadDays"
						value={String(data.defaultLeadDays ?? 30)}
						inputmode="numeric"
						autocomplete="off"
						error={contractErrors?.defaultLeadDays}
					/>
					<li>
						<button
							type="submit"
							data-save
							disabled={contractsPending}
							class="flex min-h-11 w-full items-center px-4 py-2.5 text-left text-accent active:bg-fill disabled:opacity-50"
						>
							Vorlauf sichern
						</button>
					</li>
				</ul>
			</form>
			<p class="mt-1.5 px-4 text-[13px] text-label-2" role={contractsSaved ? 'status' : undefined}>
				{contractsSaved
					? 'Vorlauf gesichert.'
					: 'So viele Tage vor Ablauf der Kündigungsfrist gilt ein Vertrag als „bald kündbar“. Je Vertrag änderbar.'}
			</p>
		</section>
	{/if}

	<ListGroup header="Über die App" footer={`Konto Planer ${__APP_VERSION__}`}>
		<ListRow
			label="Was ist neu"
			href="einstellungen/neuigkeiten"
			icon={Sparkles}
			iconColor="bg-[#af52de]"
		/>
		<ListRow
			label="Frameworks und Bibliotheken"
			href="einstellungen/software"
			icon={Blocks}
			iconColor="bg-[#8e8e93]"
		/>
	</ListGroup>

	<LogoutButton />
</Page>

<Sheet
	bind:open={passwordOpen}
	title="Passwort ändern"
	confirmLabel="Sichern"
	formId="password-form"
	confirmDisabled={pending}
>
	<form
		id="password-form"
		method="POST"
		action="?/password"
		use:enhance={() => {
			pending = true;
			return async ({ result, update }) => {
				pending = false;
				if (result.type === 'success') {
					passwordOpen = false;
					passwordSaved = true;
				}
				await update();
			};
		}}
	>
		<ul
			class="divide-y-[0.5px] divide-separator overflow-hidden rounded-[var(--radius-row)] bg-card"
		>
			<FormField
				label="Aktuelles Passwort"
				name="current"
				type="password"
				autocomplete="current-password"
				error={pwErrors?.current}
				required
			/>
		</ul>
		<ul
			class="mt-6 divide-y-[0.5px] divide-separator overflow-hidden rounded-[var(--radius-row)] bg-card"
		>
			<FormField
				label="Neues Passwort"
				name="password"
				type="password"
				autocomplete="new-password"
				error={pwErrors?.password}
				required
			/>
			<FormField
				label="Neues Passwort wiederholen"
				name="confirm"
				type="password"
				autocomplete="new-password"
				error={pwErrors?.confirm}
				required
			/>
		</ul>
		<p class="mt-1.5 px-4 text-[13px] text-label-2">
			Mindestens 10 Zeichen. Andere Geräte werden danach abgemeldet.
		</p>
	</form>
</Sheet>
