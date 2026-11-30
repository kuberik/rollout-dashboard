<svelte:options runes={true} />

<script lang="ts">
	/**
	 * ONE APP IN ONE ENVIRONMENT (ship-envs-v2, 2026-11-30). Role: a row of the Environments pipeline's columns and of the environment page's
	 * sections, the same object at two widths: the 16px status mark, the app's name, then ONE state word from `app-state-word.ts` (a hold says
	 * its cause instead: "Held by payments-svc", never truncated) and the running build. `sites` adds one small mark per region on prod.
	 * `wide` puts word and build on the name's line (the env page); the pipeline column stacks them under the name.
	 * Why nothing existing fits: AppCard is the /apps tile (env strip, glyph, card chrome); the retired GangwayTile and DayRow drew beads and
	 * history this page no longer shows. Borrows the rollout ledger's row grammar (16px status column at one x, py-3, t-ui name) and AppCard's SiteMark.
	 */
	import StatusMark from '$lib/components/StatusMark.svelte';
	import SiteMark from '$lib/components/SiteMark.svelte';
	import { href as hrefOf } from '$lib/paths';
	import { MARK_OF, type AppLine } from './pipeline';

	let { line, wide = false, quiet = false }: { line: AppLine; wide?: boolean; /** the section or group header already says the state ("Failing", "Held by Business hours"): the row drops its word, the mark keeps it */ quiet?: boolean } = $props();
	const INK: Record<AppLine['look'], string> = { failing: 'text-danger', held: 'text-held', moving: 'text-fg-muted', healthy: 'text-fg-subtle' };
	const ink = $derived(line.look === 'failing' && line.recovered ? 'text-fg-muted' : INK[line.look]);
</script>

<li class="ear" class:ear-wide={wide} data-env-app={line.app} data-look={line.look} data-state-key={line.key}>
	<a class="ear-a" href={hrefOf(line.href)}>
		<span class="ear-mark"><StatusMark state={MARK_OF[line.key]} recovered={line.recovered} label={line.word} /></span>
		<span class="ear-name t-ui">{line.app}</span>
		<span class="ear-sub">
			{#if !quiet}<span class="ear-word t-ui-sm {ink}" data-word>{line.cause ?? line.word}</span>{/if}
			{#if line.version}<span class="ear-ver t-code-sm text-fg-subtle">{line.version}</span>{/if}
			{#if line.sites.length}
				<span class="ear-sites" title={line.sites.map((s) => s.label).join(', ')} data-sites>
					{#each line.sites as s (s.label)}<SiteMark state={s.state} recovered={s.recovered} />{/each}
				</span>
			{/if}
		</span>
	</a>
</li>

<style>
	.ear { list-style: none; }
	.ear + .ear { border-top: 1px solid var(--k-line-subtle); }
	.ear-a { display: grid; grid-template-columns: 16px minmax(0, 1fr); column-gap: 8px; row-gap: 2px; align-items: center; padding: 10px 12px; min-height: 44px; color: var(--k-fg); }
	.ear-a:hover { background: var(--k-hover); }
	.ear-a:focus-visible { outline: 2px solid var(--focus-ring-color); outline-offset: -2px; }
	.ear-mark { display: inline-flex; }
	.ear-name { min-width: 0; overflow-wrap: anywhere; }
	.ear-sub { grid-column: 2; display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 8px; min-width: 0; }
	.ear-word { overflow-wrap: anywhere; }
	.ear-ver { white-space: nowrap; }
	.ear-sites { display: inline-flex; flex-wrap: wrap; gap: 2px; align-self: center; }
	/* the environment page: one line, the word, build and sites after the name, on one track for every row */
	.ear-wide .ear-a { grid-template-columns: 16px minmax(0, 220px) minmax(0, 1fr); column-gap: 12px; padding: 12px 16px; }
	.ear-wide .ear-sub { grid-column: 3; gap: 2px 12px; }
	@media (max-width: 639.98px) {
		.ear-wide .ear-a { grid-template-columns: 16px minmax(0, 1fr); padding: 12px; }
		.ear-wide .ear-sub { grid-column: 2; }
	}
</style>
