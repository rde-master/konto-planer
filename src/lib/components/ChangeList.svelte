<script lang="ts">
	import { resolve } from '$app/paths';
	import { recentAndOlder, type ChangelogEntry } from '#lib/system.js';

	let {
		entries,
		allLink = false,
		onall
	}: {
		entries: ChangelogEntry[];
		/** Below folded versions: link to the page with all versions (in the sheet). */
		allLink?: boolean;
		/** Called when that link is followed (closes the sheet). */
		onall?: () => void;
	} = $props();

	// The newest versions stay open, older ones fold away (works without JavaScript).
	const split = $derived(recentAndOlder(entries));

	/** `**bold**` in the changelog as plain/bold parts (no HTML from the file). */
	function parts(item: string): { text: string; bold: boolean }[] {
		return item
			.split(/\*\*(.+?)\*\*/)
			.map((text, i) => ({ text, bold: i % 2 === 1 }))
			.filter((p) => p.text);
	}
</script>

{#snippet entry(e: ChangelogEntry)}
	<section class="mb-6" aria-label="Version {e.version}">
		<h2 class="mb-1 text-[17px] font-semibold">{e.title}</h2>
		<p class="mb-2 text-[13px] text-label-2">Version {e.version}</p>
		{#each e.sections as s, i (i)}
			{#if s.heading && s.heading !== 'Neu'}
				<p class="mt-2 mb-1 text-[13px] font-semibold text-label-2 uppercase">{s.heading}</p>
			{/if}
			<ul class="list-disc space-y-1 pl-5 text-[15px]">
				{#each s.items as item, k (k)}
					<li>
						{#each parts(item) as p, j (j)}{#if p.bold}<strong class="font-semibold">
									{p.text}
								</strong>{:else}{p.text}{/if}{/each}
					</li>
				{/each}
			</ul>
		{/each}
	</section>
{/snippet}

{#each split.recent as e (e.version)}
	{@render entry(e)}
{/each}

{#if split.older.length}
	<details class="group" data-older-versions>
		<summary class="cursor-pointer py-2 text-[15px] text-accent">
			<span class="group-open:hidden">Ältere Versionen anzeigen ({split.older.length})</span>
			<span class="hidden group-open:inline">Ältere Versionen ausblenden</span>
		</summary>
		<div class="pt-4">
			{#each split.older as e (e.version)}
				{@render entry(e)}
			{/each}
		</div>
	</details>
	{#if allLink}
		<a
			href={resolve('einstellungen/neuigkeiten')}
			class="mt-2 inline-block py-2 text-[15px] text-accent"
			onclick={() => onall?.()}
		>
			Alle Versionen in den Einstellungen
		</a>
	{/if}
{/if}
