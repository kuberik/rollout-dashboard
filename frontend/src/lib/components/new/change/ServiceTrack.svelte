<svelte:options runes={true} />

<script lang="ts">
	/**
	 * SERVICE TRACK (change-page-why, `?opt=why`, 2026-12-03).
	 * ROLE: where ONE service's places are for ONE change, by tier: the film's environment strip (`dev ● —— staging ● —— prod ●●●`), the
	 * track of a "Where it runs" row.
	 * WHY NOT StopTrack: it draws one change's ONE position (one mark per tier, a state word at the place it reached). A service has several
	 * PLACES per tier (five prod regions), each with its own state, so a pill here holds one FilmMark per place (up to MAX_PILL_MARKS), or
	 * past that one mark per distinct state with its count ("● 11  ✕ 1"), and names a state only when the tier is not at rest.
	 * LINEAGE: StopTrack's pill (28 tall, radius 6, subtle ground; the raised surface with a strong edge for a tier that is not at rest;
	 * transparent with a dashed edge for a tier not reached), its 32px hairline connector (strong once the next tier is reached) and
	 * FilmMark for every mark. Nothing else is drawn: every word is neutral ink, hue lives only on the marks (FILM-BAR §5a, §5b, §5c).
	 * Each pill links to its (worst) place's rollout; on a phone its hit area is 44 tall by slop, the pill stays 28.
	 */
	import FilmMark from '$lib/components/home/film/FilmMark.svelte';
	import type { WherePill } from './where-model';
	let { pills, app }: { pills: WherePill[]; app: string } = $props();
</script>

<span class="sv" data-service-track>
	{#each pills as p, i (p.tier)}
		{#if i > 0}<span class="sv-join" class:sv-join--done={p.reached} aria-hidden="true"></span>{/if}
		{#if p.bare}
			<svelte:element this={p.href ? 'a' : 'span'} href={p.href ?? undefined} class="sv-bare" data-stop={p.tier} data-stop-state={p.state} data-stop-bare title={p.reached ? `${p.name}: deployed` : `${p.name}: not reached`}>
				<FilmMark mark={p.marks[0].mark} /><span class="sr-only">{p.name}{p.reached ? '' : ' not reached'}</span>
			</svelte:element>
		{:else}
		<svelte:element this={p.href ? 'a' : 'span'} href={p.href ?? undefined} class="sv-stop sv-stop--{p.reached ? 'rest' : 'next'}" data-stop={p.tier} data-stop-state={p.state} data-stop-word={p.word ?? ''} aria-label="{app} in {p.name}{p.word ? `: ${p.word}` : p.reached ? '' : ': not reached'}">
			<span class="sv-tier t-ui-sm">{p.name}{#if p.count}<span class="sv-n t-ui-sm" data-stop-count>{' · '}{p.count}</span>{/if}</span>
			{#if p.build}<span class="sv-build t-code-sm" data-stop-build>{p.build}</span>{/if}
			<span class="sv-marks">
				{#each p.marks as m, mi (mi)}<span class="sv-m"><FilmMark mark={m.mark} recovered={m.recovered} />{#if m.n != null}<span class="sv-n t-ui-sm" data-mark-count>{m.n}</span>{/if}</span>{/each}
			</span>
			{#if p.word}<span class="sv-word t-ui-sm" data-stop-state-word>{p.word}{#if p.age}<span class="sv-age t-meta" data-stop-age>{' '}{p.age}</span>{/if}</span>{/if}
		</svelte:element>
		{/if}
	{/each}
</span>

<style>
	/* the strip spans its row (the app overview's stretched lane): connectors grow from 32px */
	.sv { display: flex; flex-wrap: wrap; align-items: center; row-gap: 8px; min-width: 0; width: 100%; }
	.sv-stop { position: relative; display: inline-flex; align-items: center; gap: 8px; height: 28px; padding: 0 12px; border-radius: 6px; background: var(--k-subtle); border: 1px solid transparent; white-space: nowrap; color: var(--k-fg); text-decoration: none; flex: none; }
	a.sv-stop:hover { border-color: var(--k-line-strong); }
	.sv-stop::before { content: ''; position: absolute; inset: -8px 0; }
	.sv-tier { color: var(--k-fg); }
	.sv-build { color: var(--k-fg-muted); }
	.sv-marks { display: inline-flex; align-items: center; }
	.sv-m { display: inline-flex; align-items: center; }
	.sv-n { color: var(--k-fg-subtle); font-variant-numeric: tabular-nums; }
	.sv-m .sv-n { color: var(--k-fg-muted); }
	.sv-word { color: var(--k-fg-muted); }
	.sv-age { color: var(--k-fg-subtle); font-variant-numeric: tabular-nums; }
	/* StopTrack's `row` grammar for a multi-app row: a passed tier is a bare mark on the line; its hit area is the 44px slop */
	.sv-bare { position: relative; display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; flex: none; }
	.sv-bare::before { content: ''; position: absolute; inset: -8px -4px; }
	.sv-stop--next { background: transparent; border-color: var(--k-line); border-style: dashed; }
	.sv-stop--next .sv-tier { color: var(--k-fg-subtle); }
	.sv-join { display: block; height: 1px; flex: 1 1 32px; min-width: 32px; max-width: 160px; background: var(--k-line); }
	.sv-join--done { background: var(--k-line-strong); }
	/* a phone: the strip wraps under the name, without connectors (a wrapped one would dangle); the dashed pill already says "not reached" */
	@media (max-width: 639.98px) {
		.sv { column-gap: 8px; }
		.sv-join { display: none; }
		.sv-bare { width: 16px; }
		.sv-stop { padding: 0 8px; gap: 8px; }
	}
</style>
