<svelte:options runes={true} />

<script lang="ts">
	/**
	 * THE WAITING ROWS (envs-r10): the apps on a newer build in the previous env, and what holds each here. ROLE: the "what waits at this env's door"
	 * list. Moved out of EnvsWhy's drawer verbatim so the index's connector drawer and the env page's Waiting card draw ONE list: header
	 * `[PREV] -> [ENV]  N waiting`, then one row per app (glyph, name, build here -> build there, mark + cause or "Next in line"), capped, "+N more".
	 * `flush` = no side padding (the phone list, where the parent already insets). `count={false}` drops the "N waiting" label when the parent's card
	 * rollup already says it (one fact once). Model: why-model.ts `waiting`.
	 */
	import { ChevronRightOutline, UndoOutline } from 'flowbite-svelte-icons';
	import Chip from '$lib/components/Chip.svelte';
	import StatusMark from '$lib/components/StatusMark.svelte';
	import AppGlyph from '$lib/components/AppGlyph.svelte';
	import { href as hrefOf } from '$lib/paths';
	import { envTheme } from '../rollout-view';
	import type { WhyEnv } from './why-model';
	import './held-amber.css';

	let { env: e, cap = 8, moreHref, flush = false, count = true }: { env: WhyEnv; cap?: number; moreHref?: string; flush?: boolean; count?: boolean } = $props();
</script>

<div class="dh" class:flush>{#if e.prev}<Chip role="env" theme={envTheme(e.prev)} label={e.prev} /><span class="text-fg-subtle" aria-hidden="true">→</span>{/if}<Chip role="env" theme={envTheme(e.tier)} label={e.tier} />{#if count}<span class="t-meta tabular-nums text-fg-muted">{e.waiting.length} waiting</span>{/if}</div>
<!-- on demand: apps on a newer build in the previous env, what holds each here; capped (FILM-BAR 5c) -->
<ul class="drawer m-0 list-none p-0" class:flush data-waiting-list>
	{#each e.waiting.slice(0, cap) as x (x.app)}
		<li><a class="wrow" href={hrefOf(x.href)}>
			<AppGlyph name={x.app} size={20} /><span class="t-ui text-fg">{x.app}</span>
			<span class="builds"><span class="t-code-sm text-fg-muted">{x.to ?? '—'}</span><span class="text-fg-subtle" aria-hidden="true">→</span><span class="t-code-sm text-fg">{x.from ?? '—'}</span></span>
			<span class="cause">{#if x.cause}{#if x.rolledBack}<span class="own-rb" aria-hidden="true"><UndoOutline class="h-2.5 w-2.5" /></span>{:else}<StatusMark state={x.mark} />{/if}<span class="t-ui-sm text-fg-muted">{x.cause}</span>{:else}<StatusMark state="behind" /><span class="t-ui-sm text-fg-muted">Next in line</span>{/if}</span>
		</a></li>
	{/each}
	{#if e.waiting.length > cap}<li><a class="wrow nav-link t-ui-sm" href={hrefOf(moreHref ?? e.href)}>+{e.waiting.length - cap} more<ChevronRightOutline class="h-3 w-3" aria-hidden="true" /></a></li>{/if}
</ul>

<style>
	.dh { display: flex; align-items: center; gap: 8px; padding: 12px 16px 0; border-top: 1px solid var(--k-line-subtle); }
	.drawer { padding: 4px 16px 12px; }
	.dh.flush, .drawer.flush { padding-left: 0; padding-right: 0; }
	.wrow { display: flex; align-items: center; flex-wrap: wrap; gap: 4px 12px; min-height: 44px; padding: 4px 8px; border-radius: 6px; }
	.wrow:hover { background: var(--k-hover); }
	.wrow:focus-visible { outline: 2px solid var(--focus-ring-color); outline-offset: 2px; }
	.builds { display: inline-flex; align-items: center; gap: 8px; }
	.cause { display: inline-flex; align-items: center; gap: 8px; margin-left: auto; white-space: nowrap; }
	/* phone: every row lays out the same way: glyph + name + status on line 1 (status right), the builds under the name on line 2 */
	@media (max-width: 639.98px) {
		.wrow { display: grid; grid-template-columns: 20px minmax(0, 1fr) auto; column-gap: 8px; align-items: center; }
		.wrow .builds { grid-column: 2 / -1; grid-row: 2; }
		.wrow .cause { grid-column: 3; grid-row: 1; }
		.wrow.nav-link { display: flex; }
	}
	/* the rollback mark: StageTallies' own-rb / LookListCard's, an undo glyph in a held-ringed disc */
	.own-rb { display: inline-flex; align-items: center; justify-content: center; width: 16px; height: 16px; border-radius: 999px; border: 1px solid var(--k-held-line); color: var(--k-held-solid); background: var(--k-held-tint); flex: none; }
</style>
