<svelte:options runes={true} />

<script lang="ts">
	/**
	 * THE ROLLOUT OVERVIEW'S "N changes" (r5 rollouts lane follow-up, coordinator 2026-11-30: "the rollout Overview drops '4 changes'"). Sits on the
	 * header commit line, after CommitSummary's title and stats, when the build this place runs carries more than one change; opens the SAME list the
	 * /rollouts row opens (ChangeItems) from the SAME model (`rowChanges` -> `rowCommits`), so the two pages always agree on the count. With one change
	 * it draws nothing: the commit line stays one muted line. Needs the fleet source (FleetGate bare around it).
	 */
	import { ChevronRightOutline } from 'flowbite-svelte-icons';
	import ChangeItems from './ChangeItems.svelte';
	import { rowChanges } from './row-changes';

	let { href, app, version, ready }: { href: string; app: string; version: string; ready: boolean } = $props();
	const chg = $derived(ready ? rowChanges({ href, app, version }) : null);
	const many = $derived(!!chg && chg.items.length > 1);
	let open = $state(false);
	const uid = $props.id();
</script>

{#if many}
	<span class="hcw"><button type="button" class="hc t-ui-sm" aria-expanded={open} aria-controls="hchg-{uid}" onclick={() => (open = !open)} data-header-change-count={chg?.n}>{chg?.n} changes<ChevronRightOutline class="hc-chev h-3 w-3" aria-hidden="true" /></button></span>
	{#if open}<div class="hl" data-header-change-list><ChangeItems items={chg?.items ?? []} id="hchg-{uid}" /></div>{/if}
{/if}

<style>
	/* the row's count control at header scale: a quiet 20px chip-button, 44px reach (StrandRow `.lr-n`) */
	.hc { position: relative; display: inline-flex; align-items: center; gap: 2px; height: 20px; padding: 0 4px 0 6px; border: 1px solid var(--k-line); border-radius: 4px; background: transparent; color: var(--k-fg-muted); font-size: 12px; line-height: 16px; font-weight: 500; white-space: nowrap; cursor: pointer; font-variant-numeric: tabular-nums; flex-shrink: 0; }
	.hc:hover { background: var(--k-hover); color: var(--k-fg); }
	.hc::after { content: ''; position: absolute; inset: -13px -4px; }
	.hc :global(.hc-chev) { transition: transform 120ms ease; }
	.hc[aria-expanded='true'] :global(.hc-chev) { transform: rotate(90deg); }
	/* the open list takes its own line under the whole commit line (after History), never between the line's parts */
	.hl { flex-basis: 100%; min-width: 0; order: 2; }
	.hcw { display: contents; }
	/* the commit line wraps only when it carries a count (a one-change line is untouched) */
	:global([data-header-commit]:has(.hc)) { flex-wrap: wrap; }
	/* phone: the commit line keeps its two lines (title, stats) beside History; the count takes the next line, its list the one after */
	@media (max-width: 639.98px) {
		.hcw { display: flex; flex-basis: 100%; order: 1; padding-left: 22px; }
	}
</style>
