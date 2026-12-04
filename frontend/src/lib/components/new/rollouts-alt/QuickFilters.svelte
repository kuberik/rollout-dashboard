<svelte:options runes={true} />

<script lang="ts">
	/**
	 * QUICK FILTERS (rollouts-alt r4; r5/r6 may reuse). Role: ONE line of counted facets under the search bar: state chips (mark + neutral word + count)
	 * then environment tags (the film's Chip role="env" + count). A toggle writes the same `state:` / `env:` token the QueryBar writes, so bar and
	 * chips never disagree. Counts are over the WHOLE set (what a click would show). Not stat cells: 12/500 chips, no charts, no hue except the marks
	 * and env tags. Why not the QueryBar's menu: this shows the shape of the fleet before any click (Argo's facet counts, Linear's pills).
	 * One line at every width: on a phone the row scrolls sideways. Touch targets 44 at phone width.
	 */
	import Chip from '$lib/components/Chip.svelte';
	import StatusMark from '$lib/components/StatusMark.svelte';
	import FilmMark from '$lib/components/home/film/FilmMark.svelte';
	import { envTheme } from '../rollout-view';
	import { STATE_KEYS, type StateKey } from '../rollouts-filter';
	import type { FilterQuery } from '$lib/components/filter/filter-model';
	import type { DirFacetCount } from './dir-model';
	import { toggleState, toggleEnv, isOn, stateWord } from './dir-view';

	let { counts, filter, onchange }: { counts: DirFacetCount; filter: FilterQuery; onchange: (f: FilterQuery) => void } = $props();
	const MARK: Record<StateKey, 'failed' | 'approval' | 'held' | 'deploying' | null> = { failing: 'failed', waiting: 'approval', held: 'held', progress: 'deploying', rest: null };
	const ORDER: StateKey[] = ['failing', 'waiting', 'held', 'progress', 'rest'];
	void STATE_KEYS;
</script>

<div class="qf" role="group" aria-label="Quick filters" data-quick-filters>
	{#each ORDER as k (k)}
		{#if counts.state[k] > 0 || isOn(filter, 'state', k)}
			<button type="button" class="qc" aria-pressed={isOn(filter, 'state', k)} data-qf-state={k} onclick={() => onchange(toggleState(filter, k))}>
				<span class="m">{#if MARK[k]}<StatusMark state={MARK[k]!} />{:else}<FilmMark mark="done" />{/if}</span>{stateWord(k)}<span class="n">{counts.state[k]}</span>
			</button>
		{/if}
	{/each}
	<span class="sep" aria-hidden="true"></span>
	{#each counts.env as e (e.tier)}
		<button type="button" class="qc" aria-pressed={isOn(filter, 'env', e.tier)} data-qf-env={e.tier} aria-label="{e.tier} {e.n}" onclick={() => onchange(toggleEnv(filter, e.tier))}>
			<Chip role="env" theme={envTheme(e.tier)} label={e.tier} wide /><span class="n">{e.n}</span>
		</button>
	{/each}
</div>

<style>
	.qf { display: flex; align-items: center; gap: 8px; min-width: 0; overflow-x: auto; scrollbar-width: none; }
	.qf::-webkit-scrollbar { display: none; }
	.qc { display: inline-flex; align-items: center; gap: 8px; flex: none; min-height: 28px; padding: 0 8px; border: 1px solid var(--k-line); border-radius: 6px; background: transparent; color: var(--k-fg-muted); font-size: 12px; line-height: 16px; font-weight: 500; white-space: nowrap; cursor: pointer; }
	.qc:hover { background: var(--k-hover); }
	.qc:focus-visible { outline: 2px solid var(--k-focus); outline-offset: 2px; }
	.qc[aria-pressed='true'] { background: var(--k-inverse); border-color: var(--k-inverse); color: var(--k-fg-inverse); }
	.m { display: inline-grid; flex: none; }
	.n { font-weight: 400; font-variant-numeric: tabular-nums; opacity: 0.8; }
	.sep { flex: none; width: 1px; height: 16px; background: var(--k-line); }
	@media (max-width: 639px) { .qc { min-height: 44px; } }
</style>
