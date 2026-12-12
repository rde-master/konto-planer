<script lang="ts">
	import Page from '#lib/components/Page.svelte';
	import ListGroup from '#lib/components/ListGroup.svelte';
	import ListRow from '#lib/components/ListRow.svelte';
	import LogoutButton from '#lib/components/LogoutButton.svelte';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import { APP_VERSION, MORE_ENTRIES, isGroup } from '#lib/navigation.js';
	import { groupOpen, setGroupOpen } from '#lib/nav-groups.svelte.js';
</script>

<Page title="Mehr">
	<ListGroup>
		{#each MORE_ENTRIES as item (isGroup(item) ? item.id : item.path)}
			{#if isGroup(item)}
				<li>
					<details
						class="group/nav"
						open={groupOpen(item.id)}
						ontoggle={(e) => setGroupOpen(item.id, e.currentTarget.open)}
					>
						<summary
							class="flex min-h-11 cursor-pointer list-none items-center gap-3 px-4 py-2.5 active:bg-fill [&::-webkit-details-marker]:hidden"
						>
							<span
								class={[
									'grid size-[29px] shrink-0 place-items-center rounded-[7px] text-white',
									item.color
								]}
							>
								<item.icon class="size-[18px]" strokeWidth={2.2} />
							</span>
							<span class="flex-1">{item.label}</span>
							<span class="text-[15px] text-label-2 group-open/nav:hidden">
								{item.items.length}
							</span>
							<ChevronRight
								class="size-5 shrink-0 text-label-3 transition-transform group-open/nav:rotate-90"
								strokeWidth={2.5}
							/>
						</summary>
						<!-- The sections of the group, indented under the group's name. -->
						<ul
							class="ml-[3.25rem] divide-y-[0.5px] divide-separator border-t-[0.5px] border-separator"
						>
							{#each item.items as sub (sub.path)}
								<ListRow label={sub.label} href={sub.path} icon={sub.icon} iconColor={sub.color} />
							{/each}
						</ul>
					</details>
				</li>
			{:else}
				<ListRow label={item.label} href={item.path} icon={item.icon} iconColor={item.color} />
			{/if}
		{/each}
	</ListGroup>
	<LogoutButton />
	<p class="mt-6 text-center text-[13px] text-label-2">Konto Planer {APP_VERSION}</p>
</Page>
