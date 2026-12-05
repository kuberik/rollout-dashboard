<svelte:options runes={true} />

<script lang="ts">
	/**
	 * THE CHANGE PAGE'S SUMMARY, DRAWN (?side=a | ?side=b; Luka 2026-12-04 13:28 "this sidebar needs stylistic improvement", then "too plain").
	 * ROLE: the side column's facts card beside History: how far the change got (places, prod regions by wave) and how long it took
	 * (merge → first deploy → prod). The previous card printed five identical 48px label/value rows with labels louder than values.
	 * WHY NEW: no card drew a change's places one dot each or its timing as a pipeline. BORROWS, nothing foreign (FILM-BAR §5b):
	 *   - the film's 6px state dot (WaveMark, the strip's own mark) one per place, grouped by wave like the Progress canvas' wave columns;
	 *   - the film's Deployment pipeline card (marks joined by a 1.5px connector, one 14/500 step name per row) for ?side=b;
	 *   - the Gates/Progress dotted canvas (`.canvas-dots`, radius 8 inset) for ?side=a's horizontal pipeline.
	 * No env tags: the strip above already names the tiers (one drawing per thing); the dots group by tier with a wider gap.
	 * Type: labels 13 muted, values 14/500 ink, durations 12/500 tabular; nothing above 14.
	 * VOLUME (FILM-BAR §5c): a wave of more than MAX_WAVE_DOTS places draws ONE mixed mark and its count, so the card is the same size at 7 or 700 places.
	 */
	import WaveMark from '$lib/components/WaveMark.svelte';
	import { waveMark, type MarkSiteState } from '$lib/view-models/wave-mark';
	import { MAX_WAVE_DOTS, type SideTier, type SideTiming, type SideWave } from './side-model';

	let {
		variant,
		tiers,
		timing,
		refWord,
		placesValue,
		tallies = [],
		prodValue,
		builds,
		failed
	}: {
		variant: 'a' | 'b';
		tiers: SideTier[];
		timing: SideTiming;
		/** "Merge" for a PR, "Commit" for a direct commit */
		refWord: string;
		/** "1 of 7" (the Summary's own count, from the strip's model) */
		placesValue: string;
		/** the places not at rest, each a mark + a neutral count word ("1 held", "3 failing"): drawn under the dots, never folded into the count */
		tallies?: { state: MarkSiteState; text: string }[];
		/** "0 of 5" when prod has more than one place, else null */
		prodValue: string | null;
		builds: number;
		failed: number;
	} = $props();

	const prod = $derived(tiers.find((t) => t.tier === 'prod') ?? null);
	const wavesN = $derived(prod?.waves.length ?? 0);
	const m = (s: MarkSiteState, label: string) => waveMark([{ state: s }], label);
	const firstWord = $derived('First deploy');
	const startWord = $derived(refWord === 'Merge' ? 'Merged' : 'Committed');
</script>

{#snippet wave(w: SideWave, i: number)}
	{#if w.sites.length > MAX_WAVE_DOTS}
		<span class="cs-wave" data-side-wave={w.wave ?? i} data-side-wave-agg={w.sites.length}><WaveMark mark={waveMark(w.sites.map((s) => ({ state: s.state })), `${w.wave ? `Wave ${w.wave}` : 'Places'}: ${w.sites.length}`)} /><span class="cs-agg">{w.sites.length}</span></span>
	{:else}
		<span class="cs-wave" data-side-wave={w.wave ?? i}>{#each w.sites as s, j (j)}<span class="cs-dot" title="{s.name}{s.app ? ` · ${s.app}` : ''}" data-side-dot={s.state}><WaveMark mark={m(s.state, `${s.name}: ${s.state}`)} /></span>{/each}</span>
	{/if}
{/snippet}

{#snippet placeDots()}
	<!-- a tier of more than MAX_WAVE_DOTS places is ONE mixed mark + its count on this line (its waves are the Prod line's) -->
	<span class="cs-dots" data-side-places>{#each tiers as t (t.tier)}<span class="cs-tier" data-side-tier={t.tier}>{#if t.of > MAX_WAVE_DOTS}{@render wave({ wave: null, sites: t.waves.flatMap((w) => w.sites) }, 0)}{:else}{#each t.waves as w, i (i)}{@render wave(w, i)}{/each}{/if}</span>{/each}</span>
{/snippet}

{#snippet tally()}
	{#if tallies.length}<span class="cs-tally" data-side-tally>{#each tallies as x (x.text)}<span class="cs-ti"><WaveMark mark={m(x.state, x.text)} /><span>{x.text}</span></span>{/each}</span>{/if}
{/snippet}

{#snippet prodDots()}
	{#if prod}<span class="cs-dots" data-side-prod>{#each prod.waves as w, i (i)}<span class="cs-tier">{@render wave(w, i)}</span>{/each}</span>{/if}
{/snippet}

{#snippet node(st: MarkSiteState, label: string)}<span class="cs-node" data-side-mark={st}><WaveMark mark={m(st, label)} /></span>{/snippet}

{#snippet bnode(st: MarkSiteState, label: string)}<span class="cs-bn cs-bn-{st === 'done' ? 'done' : st === 'notreached' || st === 'notaffected' ? 'open' : 'state'}" data-side-mark={st}><WaveMark mark={m(st, label)} /></span>{/snippet}

{#snippet joinText(t: string | null, pending: string)}
	{#if t}<span class="cs-dur" data-side-dur>{t}</span>{:else}<span class="cs-pend" data-pending>{pending}</span>{/if}
{/snippet}

{#if variant === 'a'}
	<!-- ?side=a: everything the card knows drawn on ONE dotted inset (the film's canvas): the timing pipeline, then the reach lines (label, a dot per place, the count) -->
	<div class="cs-a" data-side="a">
		<div class="cs-canvas canvas-dots" data-side-canvas>
			<div class="cs-h" data-side-pipeline>
				<span class="cs-hn" data-side-node="merged">{@render node('done', startWord)}<span class="cs-hl">{startWord}</span></span>
				<span class="cs-hj" class:cs-hj-on={!!timing.toFirst}>{@render joinText(timing.toFirst, timing.pendingFirst)}</span>
				<span class="cs-hn" data-side-node="first">{@render node(timing.firstState, firstWord)}<span class="cs-hl">{firstWord}</span></span>
				<span class="cs-hj" class:cs-hj-on={!!timing.firstToProd}>{@render joinText(timing.firstToProd, timing.pendingProd)}</span>
				<span class="cs-hn" data-side-node="prod">{@render node(timing.prodState, 'Prod')}<span class="cs-hl">Prod</span></span>
			</div>
			<dl class="cs-reach">
				<div class="cs-line" data-summary-places><dt>Places</dt><dd>{@render placeDots()}<span class="cs-v" data-summary-value>{placesValue}</span></dd>{#if tallies.length}<div class="cs-trow">{@render tally()}</div>{/if}</div>
				{#if prodValue}<div class="cs-line" data-summary-prod><dt>Prod regions{#if wavesN > 1}<span class="cs-sub">{' · '}{wavesN} waves</span>{/if}</dt><dd>{@render prodDots()}<span class="cs-v" data-summary-value>{prodValue}</span></dd></div>{/if}
			</dl>
		</div>
		{#if timing.lead || builds || failed}
		<dl class="cs-rows">
			{#if timing.lead}<div class="cs-row" data-summary-toprod><dt>Lead time</dt><dd><span class="cs-v" data-summary-value>{timing.lead}</span></dd></div>{/if}
			{#if builds}<div class="cs-row" data-summary-builds><dt>Builds carrying it</dt><dd><span class="cs-v" data-summary-value>{builds}</span></dd></div>{/if}
			{#if failed}<div class="cs-row" data-summary-failed><dt>Failed deploys</dt><dd><span class="cs-v" data-summary-value>{failed}</span></dd></div>{/if}
		</dl>
		{/if}
	</div>
{:else}
	<!-- ?side=b r2 (AD side-r1): the film's Deployment pipeline drawn ON the card body (no inset box): one unbroken connector node to node,
	     green where the change has travelled, dashed where it has not; each step one 40px line (name left, its dots + count right), its tally
	     under it, and the duration of the join BELOW it as 12/500 muted text beside the line. The lead time (the joins' sum) is the card's rollup. -->
	<ol class="cs-b" data-side="b" data-side-pipeline>
		<li class="cs-st" class:cs-on={!!timing.toFirst} data-side-node="merged">
			<span class="cs-n">{@render bnode('done', startWord)}</span>
			<span class="cs-l1"><span class="cs-sn">{startWord}</span></span>
			<span class="cs-jt" data-side-join="first">{@render joinText(timing.toFirst, timing.pendingFirst)}</span>
		</li>
		<li class="cs-st" class:cs-on={!!timing.firstToProd} data-side-node="first" data-summary-places>
			<span class="cs-n">{@render bnode(timing.firstState, firstWord)}</span>
			<span class="cs-l1"><span class="cs-sn">{firstWord}</span><span class="cs-right">{@render placeDots()}<span class="cs-v" data-summary-value>{placesValue}</span></span></span>
			{#if tallies.length}<span class="cs-l2">{@render tally()}</span>{/if}
			<span class="cs-jt" data-side-join="prod">{@render joinText(timing.firstToProd, timing.pendingProd)}</span>
		</li>
		<li class="cs-st cs-last" data-side-node="prod" data-summary-prod={prodValue ? '' : undefined}>
			<span class="cs-n">{@render bnode(timing.prodState, 'Prod')}</span>
			<span class="cs-l1"><span class="cs-sn">Prod{#if wavesN > 1}<span class="cs-sub">{' · '}{wavesN} waves</span>{/if}</span>{#if prodValue}<span class="cs-right">{@render prodDots()}<span class="cs-v" data-summary-value>{prodValue}</span></span>{/if}</span>
		</li>
		{#if builds}<li class="cs-row cs-brow" data-summary-builds><span class="cs-bl">Builds carrying it</span><span class="cs-v" data-summary-value>{builds}</span></li>{/if}
	</ol>
{/if}

<style>
	/* shared: one row grammar, 40px, label 13 muted left, the drawing + the 14/500 value right */
	.cs-rows { margin: 0; }
	.cs-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 40px; padding: 0 16px; border-top: 1px solid var(--k-line-subtle); }
	.cs-row dt { flex: none; font-size: 13px; line-height: 18px; font-weight: 400; color: var(--k-fg-muted); white-space: nowrap; }
	.cs-row dd { display: flex; min-width: 0; align-items: center; justify-content: flex-end; gap: 12px; margin: 0; }
	.cs-v { font-size: 14px; line-height: 20px; font-weight: 500; color: var(--k-fg); font-variant-numeric: tabular-nums; white-space: nowrap; }
	.cs-sub { font-weight: 400; color: var(--k-fg-muted); }
	/* the dots: 16px slots touching inside a wave (the dot is 6, so 10px of air), 6px between waves, 12px between tiers */
	.cs-dots { display: inline-flex; flex: none; align-items: center; gap: 12px; }
	.cs-tier { display: inline-flex; align-items: center; gap: 6px; }
	.cs-wave { display: inline-flex; align-items: center; }
	.cs-dot { display: inline-flex; }
	.cs-agg { margin-left: 2px; font-size: 12px; line-height: 16px; font-weight: 500; color: var(--k-fg-muted); font-variant-numeric: tabular-nums; }
	.cs-dur { font-size: 12px; line-height: 16px; font-weight: 500; color: var(--k-fg); font-variant-numeric: tabular-nums; white-space: nowrap; }
	.cs-pend { font-size: 12px; line-height: 16px; font-weight: 400; color: var(--k-fg-subtle); white-space: nowrap; }

	/* the pipeline node: the film's 20px step ring (surface fill, one hairline) round the state's 6px dot */
	.cs-node { position: relative; z-index: 1; display: inline-flex; flex: none; width: 20px; height: 20px; align-items: center; justify-content: center; border: 1px solid var(--k-line-strong); border-radius: 9999px; background: var(--k-surface); }

	/* ── ?side=a: the canvas inset, 12px in from the card, radius 8, the pipeline centred on it */
	.cs-a { container: csa / inline-size; }
	.cs-canvas { margin: 12px; border: 1px solid var(--k-line-subtle); border-radius: 8px; padding: 24px 16px 8px; }
	.cs-h { display: grid; grid-template-columns: auto minmax(40px, 1fr) auto minmax(40px, 1fr) auto; align-items: start; padding: 0 4px 16px; }
	.cs-hn { display: flex; flex-direction: column; align-items: center; gap: 8px; }
	.cs-hl { font-size: 12px; line-height: 16px; font-weight: 500; color: var(--k-fg-muted); white-space: nowrap; }
	/* a join: the 1.5px connector at the nodes' centre (y 10), its duration riding on it */
	.cs-hj { position: relative; display: flex; justify-content: center; height: 20px; }
	.cs-hj::before { content: ''; position: absolute; left: 0; right: 0; top: 9.25px; border-top: 1.5px dashed var(--k-line-strong); }
	.cs-hj-on::before { border-top-style: solid; }
	.cs-hj > :global(span) { position: relative; top: -16px; padding: 0 6px; }
	.cs-reach { margin: 0; border-top: 1px solid var(--k-line-subtle); }
	.cs-line { display: flex; min-height: 40px; align-items: center; justify-content: space-between; column-gap: 12px; row-gap: 0; }
	.cs-line { flex-wrap: wrap; }
	.cs-trow { display: flex; flex-basis: 100%; justify-content: flex-end; padding-bottom: 8px; }
	.cs-tally { display: inline-flex; flex-wrap: wrap; justify-content: flex-end; column-gap: 12px; row-gap: 4px; }
	.cs-ti { display: inline-flex; align-items: center; font-size: 12px; line-height: 16px; font-weight: 500; color: var(--k-fg-muted); font-variant-numeric: tabular-nums; white-space: nowrap; }
	.cs-line + .cs-line { border-top: 1px solid var(--k-line-subtle); }
	.cs-line dt { flex: none; font-size: 13px; line-height: 18px; color: var(--k-fg-muted); white-space: nowrap; }
	.cs-line dd { display: flex; flex: 1 0 auto; align-items: center; justify-content: flex-end; gap: 12px; margin: 0; }

	/* ── ?side=b r2: the pipeline on the card body. Grid: a 16px node column at x 16, the content from x 44 (16 + 16 + 12) */
	.cs-b { container: csb / inline-size; margin: 0; padding: 8px 0 0; list-style: none; }
	.cs-st { position: relative; display: grid; grid-template-columns: 16px minmax(0, 1fr); column-gap: 12px; padding: 0 16px; }
	.cs-n { grid-column: 1; grid-row: 1; display: flex; height: 40px; align-items: center; position: relative; z-index: 1; }
	.cs-l1 { grid-column: 2; grid-row: 1; display: flex; min-height: 40px; flex-wrap: wrap; align-items: center; justify-content: space-between; column-gap: 12px; }
	.cs-l2 { grid-column: 2; display: flex; justify-content: flex-end; margin-top: -6px; padding-bottom: 6px; }
	.cs-jt { grid-column: 2; display: flex; height: 24px; align-items: center; }
	.cs-sn { flex: none; font-size: 14px; line-height: 20px; font-weight: 500; color: var(--k-fg); white-space: nowrap; }
	.cs-right { display: flex; flex: 1 0 auto; align-items: center; justify-content: flex-end; gap: 12px; }
	/* the connector: from this node's centre (y 20) to the next node's centre (the li's bottom + 20), ONE line through tallies and joins */
	.cs-st:not(.cs-last)::after { content: ''; position: absolute; left: 23.25px; top: 20px; bottom: -20px; border-left: 1.5px dashed var(--k-line-strong); }
	.cs-st.cs-on::after { border-left: 1.5px solid var(--k-success-solid); }
	/* the node: the film's step disc. Done = the success tint disc round its dot; a state = surface disc + hairline; not yet = the dashed ring alone */
	.cs-bn { display: inline-flex; width: 16px; height: 16px; align-items: center; justify-content: center; border-radius: 9999px; background: var(--k-surface); }
	.cs-bn-done { background: color-mix(in oklab, var(--k-success-solid) 22%, var(--k-surface)); }
	.cs-bn-state { box-shadow: inset 0 0 0 1px var(--k-line-strong); }
	.cs-brow { list-style: none; margin-top: 8px; }
	.cs-bl { font-size: 13px; line-height: 18px; color: var(--k-fg-muted); }
	@container csb (max-width: 380px) {
		.cs-right { flex-basis: 100%; justify-content: space-between; padding-bottom: 8px; }
	}
	@container csa (max-width: 400px) {
		.cs-line { flex-wrap: wrap; row-gap: 0; padding: 10px 0; }
		.cs-line dd { flex-basis: 100%; justify-content: space-between; }
	}
</style>
