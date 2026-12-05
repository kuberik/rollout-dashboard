<svelte:options runes={true} />

<script lang="ts">
	/**
	 * SERVICE TRACK (change-page-why, `?opt=why`, 2026-12-03).
	 * ROLE: where ONE service's places are for ONE change, by tier: the film's environment strip (`dev ● —— staging ● —— prod ●●●`), the
	 * track of a "Where it runs" row.
	 * WHY NOT StopTrack: it draws one change's ONE position (one mark per tier, a state word at the place it reached). A service has several
	 * PLACES per tier (five prod regions), each with its own state, so a pill holds the tier name, ONE FilmMark (the worst place's) and one count:
	 * r5 (R4B-1, binding) the places of the tier that CARRY this change ("prod · 3 of 3", "prod · 2 of 3"), never the failing count; failing is the mark. It never prints the state word or its age: the row's state column does.
	 * r4 COLUMNS: from a 640px container the track is `display: contents` and every pill / connector sits in the list's shared tier column
	 * (`--col`, set from the union of the shown rows' tiers), so a tier starts at one x on every row; the connector is the film's FIXED 40px column.
	 * A passed tier of a > 3-app row is a bare 8px dot (FilmMark has no 8px size; this is its done dot at 8, same --k-success-solid); a tier not
	 * reached is always a labelled dashed pill.
	 * LINEAGE: StopTrack's pill (28 tall, radius 6, subtle ground; the raised surface with a strong edge for a tier that is not at rest;
	 * transparent with a dashed edge for a tier not reached), its 32px hairline connector (strong once the next tier is reached) and
	 * FilmMark for every mark. Nothing else is drawn: every word is neutral ink, hue lives only on the marks (FILM-BAR §5a, §5b, §5c).
	 * Each pill links to its (worst) place's rollout; on a phone its hit area is 44 tall by slop, the pill stays 28.
	 */
	import FilmMark from '$lib/components/home/film/FilmMark.svelte';
	import type { WherePill } from './where-model';
	/** `tiers`: the list's shared tier columns, in order; `col0`: the grid column of the first one (each tier takes col0 + 2k, the 40px join sits between) */
	let { pills, app, tiers, col0, waves = null }: { pills: WherePill[]; app: string; tiers: string[]; col0: number; /** ?opt=better: waves per tier; a tier NOT reached draws one hollow ring per wave (the default strip's "prod ◌◌◌"), so the strip agrees with the Summary's "0 of 5 · 3 waves" */ waves?: Record<string, number> | null } = $props();
	const colOf = (tier: string): number => col0 + 2 * Math.max(0, tiers.indexOf(tier));
	const idxOf = (tier: string): number => tiers.indexOf(tier);
</script>

<span class="sv" data-service-track>
	{#each pills as p, i (p.tier)}
		{@const next = pills[i + 1] && idxOf(pills[i + 1].tier) === idxOf(p.tier) + 1 ? pills[i + 1] : null}
		<span class="sv-cell" style="--col: {colOf(p.tier)}">
		{#if p.bare}
			<svelte:element this={p.href ? 'a' : 'span'} href={p.href ?? undefined} class="sv-bare" data-stop={p.tier} data-stop-state={p.state} data-stop-bare title="{p.name}: deployed">
				<FilmMark mark="done" /><span class="sr-only">{p.name} deployed</span>
			</svelte:element>
		{:else}
		<svelte:element this={p.href ? 'a' : 'span'} href={p.href ?? undefined} class="sv-stop sv-stop--{!p.reached ? 'next' : p.state === 'rest' ? 'rest' : 'stop'}" data-stop={p.tier} data-stop-state={p.state} data-stop-word={p.word ?? ''} aria-label="{app} in {p.name}{p.word ? `: ${p.word}` : p.reached ? '' : ': not reached'}{p.countText ? `, ${p.countText}` : ''}{!p.reached && (waves?.[p.tier] ?? 0) > 1 ? `, ${waves?.[p.tier]} waves` : ''}">
			<span class="sv-tier t-ui-sm">{p.name}</span>
			{#if p.build}<span class="sv-build t-code-sm" data-stop-build>{p.build}</span>{/if}
			{#each p.marks as m, mi (mi)}<FilmMark mark={m.mark} recovered={m.recovered} />{/each}{#if !p.reached && p.word !== 'Newer build' && waves?.[p.tier]}<span class="sv-waves" data-stop-waves={waves[p.tier]}>{#each Array(waves[p.tier]) as _, wi (wi)}<FilmMark mark="notreached" />{/each}</span>{/if}
			{#if p.countText}<span class="sv-n t-ui-sm" data-stop-count>{p.countText}</span>{/if}
		</svelte:element>
		{/if}
		{#if next}<span class="sv-tail" class:sv-line--done={next.reached} aria-hidden="true"></span>{/if}
		</span>
		{#if next}<span class="sv-join" class:sv-line--done={next.reached} style="--col: {colOf(p.tier) + 1}" aria-hidden="true"></span>{/if}
	{/each}
</span>

<style>
	/* phone: the strip wraps under the name's line, without connectors (a wrapped one would dangle); the dashed pill already says "not reached" */
	.sv { display: flex; flex-wrap: wrap; align-items: center; column-gap: 8px; row-gap: 8px; min-width: 0; width: 100%; }
	.sv-stop { position: relative; display: inline-flex; align-items: center; gap: 8px; height: 28px; padding: 0 8px 0 12px; border-radius: 6px; background: var(--k-subtle); border: 1px solid transparent; white-space: nowrap; color: var(--k-fg); text-decoration: none; flex: none; justify-self: start; }
	a.sv-stop:hover { border-color: var(--k-line-strong); }
	/* the phone's 44px slop (hit-32 style: an invisible ::before, the pill stays 28 and its drawing is unchanged) */
	.sv-stop::before { content: ''; position: absolute; inset: -10px min(0px, calc((100% - 44px) / 2)); }
	/* r5 (R4A-7): a passed tier is ONE quiet filled look (subtle ground, muted tier word); the stopping tier is the raised one (StopTrack's
	   `--here`: the surface, a strong edge and the 1px lift), so the emphasis is the same in both themes */
	.sv-tier { color: var(--k-fg-muted); }
	.sv-build { color: var(--k-fg-muted); }
	.sv-n { color: var(--k-fg-muted); font-variant-numeric: tabular-nums; }
	/* a passed tier of a > 3-app row: a bare 8px dot on the line; its hit area is the 44px slop */
	.sv-bare { position: relative; display: inline-flex; align-items: center; justify-content: center; width: 16px; height: 28px; flex: none; justify-self: start; }
	.sv-bare::before { content: ''; position: absolute; inset: -8px -14px; }
	.sv-stop--stop { background: var(--k-surface); border-color: var(--k-line-strong); box-shadow: 0 1px 2px color-mix(in oklab, var(--k-fg) 8%, transparent); }
	.sv-stop--stop .sv-tier { color: var(--k-fg); }
	/* r5: the dashed edge is the strong hairline, so a tier not reached keeps a visible edge in dark too (B r5: ΔL 0.049 read as bare text) */
	.sv-stop--next { background: transparent; border-color: var(--k-line-strong); border-style: dashed; padding: 0 12px; }
	.sv-stop--next .sv-tier { color: var(--k-fg-subtle); }
	.sv-cell { display: contents; }
	/* ?opt=better: a tier not reached keeps its dashed pill and draws its waves' hollow rings (the default strip's prod ◌◌◌) */
	.sv-waves { display: inline-flex; align-items: center; gap: 4px; }
	.sv-stop--next:has(.sv-waves) { padding-right: 8px; }
	.sv-tail, .sv-join { display: none; height: 1px; background: var(--k-line); }
	.sv-line--done { background: var(--k-line-strong); }
	/* from 640: the shared tier columns of the list (ChangeWhere's grid); this track dissolves into them */
	@container (min-width: 640px) {
		.sv { display: contents; }
		/* a tier's cell holds its pill (or dot) and a hairline to the end of the column; the fixed 40px join column continues it to the next tier */
		.sv-cell { display: flex; align-items: center; grid-column: var(--col); grid-row: 1; min-width: 0; }
		.sv-tail { display: block; flex: 1 1 0; min-width: 0; }
		.sv-join { display: block; grid-column: var(--col); grid-row: 1; align-self: center; width: 100%; }
		.sv-bare { width: auto; margin-right: 4px; }
	}
</style>
