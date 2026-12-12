<script lang="ts">
	import { resolve } from '$app/paths';
	import Page from '#lib/components/Page.svelte';
	import CopyButton from '#lib/components/CopyButton.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<Page title={data.title} back={{ path: 'hilfe', label: 'Hilfe' }} layout="narrow">
	<article class="help rounded-[var(--radius-card)] bg-card p-5 text-[16px] leading-relaxed">
		{#each data.blocks as block, i (i)}
			{#if block.kind === 'html'}
				<!-- Rendered from docs/hilfe in the repo; helpBlocks() escapes all text. -->
				<!-- eslint-disable-next-line svelte/no-at-html-tags -->
				{@html block.html}
			{:else}
				<!-- Code stays plain text: Svelte escapes it, the button copies it unchanged. -->
				<div class="help-code relative">
					<pre><code>{block.code}</code></pre>
					<CopyButton
						text={block.code}
						label="Befehl kopieren"
						caption="Kopieren"
						class="absolute top-1.5 right-1.5 bg-card text-[13px]"
					/>
				</div>
			{/if}
		{/each}
	</article>
	{#if data.next}
		<a
			href={resolve(`hilfe/${data.next.slug}`)}
			class="mt-6 block text-center text-[17px] text-accent"
		>
			Weiter: {data.next.title}
		</a>
	{/if}
</Page>

<style>
	.help :global(h2) {
		margin: 1.5rem 0 0.5rem;
		font-size: 20px;
		font-weight: 700;
		scroll-margin-top: 5rem;
	}
	.help :global(h3) {
		margin: 1.5rem 0 0.25rem;
		font-size: 18px;
		font-weight: 600;
		scroll-margin-top: 5rem;
	}
	.help :global(h2:first-child),
	.help :global(h3:first-child) {
		margin-top: 0;
	}
	.help :global(p),
	.help :global(ul),
	.help :global(ol),
	.help :global(pre) {
		margin: 0.5rem 0;
	}
	.help :global(ul) {
		list-style: disc;
		padding-left: 1.25rem;
	}
	.help :global(ol) {
		list-style: decimal;
		padding-left: 1.25rem;
	}
	.help :global(code) {
		font-family: ui-monospace, monospace;
		font-size: 0.9em;
	}
	/* Long commands wrap inside the box instead of hiding behind its edge on phones. */
	.help :global(pre) {
		white-space: pre-wrap;
		overflow-wrap: anywhere;
		border-radius: 10px;
		background: var(--color-fill);
		padding: 0.75rem;
		font-size: 13px;
		line-height: 1.6;
	}
	/* The wrapper takes the spacing, so the copy button sits in the corner of the box. */
	.help-code {
		margin: 0.5rem 0;
	}
	.help-code pre {
		margin: 0;
	}
	/* Room for the copy button in the top right corner of a command. */
	.help-code:has(:global([data-copy-button])) pre {
		padding-top: 2.5rem;
	}
	.help :global(a) {
		color: var(--color-accent);
	}
</style>
