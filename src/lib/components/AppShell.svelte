<script lang="ts">
	import type { Snippet } from 'svelte';
	import { page } from '$app/state';
	import {
		APP_VERSION,
		PLAN_GROUP,
		SECTIONS,
		TABS,
		isActive,
		isGroup,
		isGroupActive,
		isTabActive,
		resolvePath
	} from '#lib/navigation.js';
	import { groupOpen, navGroupsReady, setGroupOpen } from '#lib/nav-groups.svelte.js';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import Plus from '@lucide/svelte/icons/plus';
	import QuickEntry from './QuickEntry.svelte';
	import SavedToast from './SavedToast.svelte';
	import FullText from './FullText.svelte';
	import type { QuickTemplate } from './QuickEntry.svelte';

	type QuickOptions = {
		bookingAccounts: { value: string; label: string }[];
		categoryGroups: { label: string; options: { value: string; label: string }[] }[];
		templates: QuickTemplate[];
	};

	/** `quick`: options of the quick entry; without accounts the plus button is hidden. */
	let { children, quick }: { children: Snippet; quick?: QuickOptions } = $props();

	let quickEntry: { start: () => void } | undefined = $state();

	// Opening a page of a group unfolds it (sidebar and "Mehr").
	$effect(() => {
		navGroupsReady();
	});
	$effect(() => {
		if (isGroupActive(PLAN_GROUP, page.url.pathname)) setGroupOpen(PLAN_GROUP.id, true);
	});
</script>

<div class="min-h-dvh md:flex">
	<!-- Desktop sidebar -->
	<nav
		aria-label="Hauptnavigation"
		class="sticky top-3 m-3 hidden h-[calc(100dvh-1.5rem)] w-60 shrink-0 flex-col rounded-[1.75rem] p-3 glass md:flex"
	>
		<div class="flex items-center gap-2.5 px-3 pt-2 pb-5">
			<img src="/favicon.svg" alt="" class="size-8 rounded-[0.55rem]" />
			<span class="text-[17px] font-semibold">Konto Planer</span>
		</div>
		<ul class="flex min-h-0 flex-col gap-0.5 overflow-y-auto">
			{#each SECTIONS as item (isGroup(item) ? item.id : item.path)}
				{#if isGroup(item)}
					{@const inside = isGroupActive(item, page.url.pathname)}
					<li>
						<details
							class="group/nav"
							open={groupOpen(item.id) || inside}
							ontoggle={(e) => setGroupOpen(item.id, e.currentTarget.open)}
						>
							<summary
								class={[
									'flex cursor-pointer list-none items-center gap-3 rounded-xl px-3 py-2 text-[15px] transition-colors hover:bg-fill [&::-webkit-details-marker]:hidden',
									inside && 'font-medium'
								]}
							>
								<item.icon class="size-5 text-accent" strokeWidth={2} />
								<span class="flex-1">{item.label}</span>
								<ChevronRight
									class="size-4 text-label-3 transition-transform group-open/nav:rotate-90"
									strokeWidth={2.5}
								/>
							</summary>
							<ul class="mt-0.5 ml-5 flex flex-col gap-0.5 border-l border-separator pl-2">
								{#each item.items as sub (sub.path)}
									{@const active = isActive(sub.path, page.url.pathname)}
									<li>
										<!-- eslint-disable svelte/no-navigation-without-resolve -- resolvePath() wraps resolve() -->
										<a
											href={resolvePath(sub.path)}
											aria-current={active ? 'page' : undefined}
											class={[
												'flex items-center gap-3 rounded-xl px-3 py-1.5 text-[15px] transition-colors',
												active ? 'bg-accent font-medium text-accent-contrast' : 'hover:bg-fill'
											]}
										>
											<sub.icon class={['size-[18px]', !active && 'text-accent']} strokeWidth={2} />
											{sub.label}
										</a>
									</li>
								{/each}
							</ul>
						</details>
					</li>
				{:else}
					{@const active = isActive(item.path, page.url.pathname)}
					<li>
						<!-- eslint-disable svelte/no-navigation-without-resolve -- resolvePath() wraps resolve() -->
						<a
							href={resolvePath(item.path)}
							aria-current={active ? 'page' : undefined}
							class={[
								'flex items-center gap-3 rounded-xl px-3 py-2 text-[15px] transition-colors',
								active ? 'bg-accent font-medium text-accent-contrast' : 'hover:bg-fill'
							]}
						>
							<item.icon class={['size-5', !active && 'text-accent']} strokeWidth={2} />
							{item.label}
						</a>
					</li>
				{/if}
			{/each}
		</ul>
		<div class="mt-auto"></div>
		{#if quick?.bookingAccounts.length}
			<div class="px-1 pb-1">
				<button
					type="button"
					onclick={() => quickEntry?.start()}
					class="flex w-full items-center justify-center gap-2 rounded-full bg-accent px-4 py-2.5 text-[15px] font-semibold text-accent-contrast active:opacity-80"
				>
					<Plus class="size-5" strokeWidth={2.4} />
					Schnellerfassung
				</button>
			</div>
		{/if}
		<p class="px-3 pt-2 text-[12px] text-label-2" aria-label="Version">Version {APP_VERSION}</p>
	</nav>

	<main class="min-w-0 flex-1 pb-48 md:pb-10">
		{@render children()}
	</main>
	<SavedToast />
	<FullText />

	<!-- Phone: floating tab bar -->
	<nav
		aria-label="Hauptnavigation"
		class="fixed inset-x-0 bottom-0 z-40 flex justify-center px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:hidden"
	>
		<ul class="flex w-full max-w-md items-stretch justify-around rounded-full p-1.5 glass">
			{#each TABS as tab (tab.path)}
				{@const active = isTabActive(tab.path, page.url.pathname)}
				<li class="flex-1">
					<!-- eslint-disable svelte/no-navigation-without-resolve -- resolvePath() wraps resolve() -->
					<a
						href={resolvePath(tab.path)}
						aria-current={active ? 'page' : undefined}
						class={[
							'flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-full text-[10px] font-medium transition-colors',
							active ? 'bg-fill-strong text-accent' : 'text-label-2'
						]}
					>
						<tab.icon class="size-[22px]" strokeWidth={active ? 2.4 : 2} />
						{tab.label}
					</a>
				</li>
			{/each}
		</ul>
	</nav>
	{#if quick}
		<QuickEntry
			bind:this={quickEntry}
			accounts={quick.bookingAccounts}
			categories={quick.categoryGroups}
			templates={quick.templates}
		/>
	{/if}
</div>
