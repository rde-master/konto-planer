<script lang="ts">
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import ChevronsUpDown from '@lucide/svelte/icons/chevrons-up-down';
	import Check from '@lucide/svelte/icons/check';
	import Search from '@lucide/svelte/icons/search';
	import { onMount } from 'svelte';
	import Sheet from './Sheet.svelte';
	import { accountColorCss } from '#lib/colors.js';
	import { filterChoices } from '#lib/assign-options.js';

	type Option = { value: string; label: string; color?: string | null; detail?: string };
	type Group = { label: string; color?: string | null; options: Option[] };

	/**
	 * List row like `SelectField`, but the choice opens a sheet with a clear list (colour dots,
	 * groups, search). The native <select> stays in the form (visually hidden once the page
	 * runs JavaScript), so the field works without JavaScript and keeps its label.
	 */
	let {
		label,
		name,
		options,
		groups = [],
		value = '',
		error,
		title = label,
		onchange
	}: {
		label: string;
		name: string;
		options: Option[];
		/** Options under a heading (e.g. main category with its subcategories). */
		groups?: Group[];
		value?: string;
		error?: string;
		/** Title of the sheet. */
		title?: string;
		onchange?: (value: string) => void;
	} = $props();

	const id = $props.id();
	let select: HTMLSelectElement | undefined = $state();
	let ready = $state(false);
	let open = $state(false);
	let query = $state('');
	// The shown choice follows the prop and every change of the native field.
	let current = $derived(value);

	onMount(() => {
		ready = true;
		const form = select?.form;
		const reset = () => queueMicrotask(() => (current = select?.value ?? ''));
		form?.addEventListener('reset', reset);
		return () => form?.removeEventListener('reset', reset);
	});

	const all = $derived([
		...options.map((o) => ({ ...o, group: null as Group | null })),
		...groups.flatMap((g) => g.options.map((o) => ({ ...o, group: g })))
	]);
	const chosen = $derived(all.find((o) => o.value === current) ?? all[0]);
	const many = $derived(all.length > 8);
	const shownOptions = $derived(filterChoices(options, query));
	const shownGroups = $derived(
		groups
			.map((g) => ({
				...g,
				options:
					query.trim() &&
					g.label.toLocaleLowerCase('de').includes(query.trim().toLocaleLowerCase('de'))
						? g.options
						: filterChoices(g.options, query)
			}))
			.filter((g) => g.options.length)
	);

	function choose(next: string) {
		open = false;
		if (!select || next === current) return;
		select.value = next;
		current = next;
		select.dispatchEvent(new Event('change', { bubbles: true }));
		select.dispatchEvent(new Event('input', { bubbles: true }));
	}

	function show() {
		query = '';
		current = select?.value ?? current;
		open = true;
	}

	const colorOf = (o: { color?: string | null }, g: Group | null) => o.color ?? g?.color ?? null;
</script>

{#snippet dot(color: string | null | undefined)}
	{#if color}
		<span
			class="size-3 shrink-0 rounded-full"
			style:background-color={accountColorCss(color)}
			aria-hidden="true"
		></span>
	{/if}
{/snippet}

{#snippet row(o: Option, g: Group | null)}
	<li>
		<button
			type="button"
			data-picker-option={o.value}
			aria-pressed={o.value === current}
			onclick={() => choose(o.value)}
			class="flex min-h-11 w-full items-center gap-3 px-4 py-2 text-left active:bg-fill"
		>
			{@render dot(colorOf(o, g))}
			<span class="min-w-0 flex-1">
				<span class="block truncate text-[17px]">{o.label}</span>
				{#if o.detail}<span class="block truncate text-[13px] text-label-2">{o.detail}</span>{/if}
			</span>
			{#if o.value === current}<Check class="size-5 shrink-0 text-accent" aria-hidden="true" />{/if}
		</button>
	</li>
{/snippet}

<li class="relative flex min-h-11 flex-wrap items-center gap-x-3 px-4 py-1.5">
	<label for={id} class="flex-1 text-[17px]">{label}</label>
	<!-- With JavaScript the button covers the whole row (`after:`), the label included. -->
	<span class={['flex max-w-[70%] min-w-0 items-center', ready ? 'justify-end' : 'relative']}>
		<select
			bind:this={select}
			{id}
			{name}
			value={current}
			tabindex={ready ? -1 : undefined}
			aria-invalid={error ? 'true' : undefined}
			aria-describedby={error ? `${id}-err` : undefined}
			onchange={(e) => {
				current = e.currentTarget.value;
				onchange?.(current);
			}}
			class={ready
				? 'sr-only'
				: 'max-w-full appearance-none truncate bg-transparent py-1.5 pr-6 text-right text-[17px] text-label-2 outline-none'}
		>
			{#each options as option (option.value)}
				<option value={option.value}>{option.label}</option>
			{/each}
			{#each groups as group (group.label)}
				<optgroup label={group.label}>
					{#each group.options as option (option.value)}
						<option value={option.value}>{option.label}</option>
					{/each}
				</optgroup>
			{/each}
		</select>
		{#if ready}
			<button
				type="button"
				data-picker={name}
				aria-haspopup="dialog"
				aria-describedby={error ? `${id}-err` : undefined}
				onclick={show}
				class="flex max-w-full min-w-0 items-center gap-2 py-1.5 text-[17px] text-label-2 after:absolute after:inset-0 after:content-['']"
			>
				<span class="sr-only">{label}:</span>
				{#if chosen}{@render dot(colorOf(chosen, chosen.group))}{/if}
				<span class="truncate">
					{#if chosen?.group && !chosen.label.startsWith(chosen.group.label)}
						<span class="text-label-3">{chosen.group.label} ›</span>
					{/if}
					{chosen?.label ?? ''}
				</span>
				<ChevronRight class="size-4 shrink-0 text-label-3" aria-hidden="true" />
			</button>
		{:else}
			<ChevronsUpDown class="pointer-events-none absolute right-0 size-4 text-label-3" />
		{/if}
	</span>
	{#if error}<span id="{id}-err" class="w-full pb-1 text-[13px] text-danger">{error}</span>{/if}
	{#if open}
		<Sheet bind:open {title} closeLabel="Abbrechen" large={groups.length > 0}>
			{#if many}
				<div class="mx-4 mb-3 flex items-center gap-2 rounded-[10px] bg-fill px-3">
					<Search class="size-4 text-label-3" aria-hidden="true" />
					<input
						type="search"
						bind:value={query}
						aria-label="Liste durchsuchen"
						placeholder="Suchen"
						onkeydown={(e) => {
							// Enter must not send the surrounding form.
							if (e.key === 'Enter') e.preventDefault();
						}}
						class="min-w-0 flex-1 bg-transparent py-2 text-[17px] outline-none"
					/>
				</div>
			{/if}
			{#if shownOptions.length}
				<ul
					class="mx-4 mb-4 divide-y divide-separator overflow-hidden rounded-[var(--radius-row)] bg-card"
				>
					{#each shownOptions as o (o.value)}{@render row(o, null)}{/each}
				</ul>
			{/if}
			{#each shownGroups as g (g.label)}
				<section class="mb-4" aria-label={g.label}>
					<h3 class="mx-8 mb-1 flex items-center gap-2 text-[13px] text-label-2 uppercase">
						{@render dot(g.color)}{g.label}
					</h3>
					<ul
						class="mx-4 divide-y divide-separator overflow-hidden rounded-[var(--radius-row)] bg-card"
					>
						{#each g.options as o (o.value)}{@render row(o, g)}{/each}
					</ul>
				</section>
			{/each}
			{#if !shownOptions.length && !shownGroups.length}
				<p class="px-4 py-6 text-center text-[15px] text-label-2">Nichts gefunden.</p>
			{/if}
		</Sheet>
	{/if}
</li>
