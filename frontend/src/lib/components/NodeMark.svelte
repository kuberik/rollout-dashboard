<svelte:options runes={true} />

<script lang="ts">
	/**
	 * ONE MARK PER NODE (?opt=wavemark | wavedots | wavebar, Luka 2026-12-04: "the split disc is weird"). ROLE: the mark of a strip node
	 * (an environment box, an /apps lane cell) that holds SEVERAL sites, drawn as ONE object instead of a pie per wave. WHY NEW: WaveMark
	 * draws one wave; nothing drew a node of many sites as one object. BORROWS: WaveMark's own single-state badges (pause bars, undo, "!",
	 * clock, deploying arc, the solid failed disc), the strip's 16px slot, the t-card-rollup role for counts; the bar takes the 4px tag
	 * radius and the state solids, nothing else.
	 *
	 *   wavemark  the most urgent site's own mark (severity.ts order); `count` adds "Held 1 of 3" after it (EnvRow puts it after its word instead)
	 *   wavedots  one mark per site, topology order, at most 5 (the most urgent are kept), then "+N"
	 *   wavebar   one 40x6 bar, a segment per site in topology order; the same width at 2 sites or 12
	 *
	 * Callers pass the sites in topology order (wave, leader, name), never by state, so a state change repaints and moves nothing.
	 */
	import WaveMark from '$lib/components/WaveMark.svelte';
	import StatusMark from '$lib/components/StatusMark.svelte';
	import { waveMark, nodeMark, siteDots, kindOf, type MarkKind, type MarkSiteState, type WaveOpt } from '$lib/view-models/wave-mark';
	import { TONE } from '$lib/view-models/state-tone';

	type Site = { key?: string; name?: string; state: MarkSiteState; recovered?: boolean; here?: boolean; /** null / absent = no waves */ wave?: number | null };
	let { sites, opt, label = '', count = false, stageRow = undefined }: { sites: Site[]; opt: WaveOpt; label?: string; /** wavemark: print "k of N" after the mark (a caller without a state word) */ count?: boolean; /** data-stage-row prefix (EnvRow's hooks) */ stageRow?: string } = $props();

	const nm = $derived(nodeMark(sites, label));
	const dots = $derived(siteDots(sites));
	/** the bar's segment ink: a kind's own solid (held, paused and rolled back share the held amber, as WaveMark's slices do) */
	const segInk = (k: MarkKind) => (k === 'paused' || k === 'rolledBack' ? TONE.held.solid : TONE[k].solid);
	const kOf = (x: Site) => kindOf(x.state, x.recovered === true);
	const keyOf = (x: Site, i: number) => x.key ?? x.name ?? String(i);
	/** the first site of a wave after the first: it opens the wider gap */
	const opensWave = (xs: Site[], i: number) => i > 0 && xs[i].wave != null && xs[i - 1].wave != null && xs[i].wave !== xs[i - 1].wave;
</script>

{#if opt === 'wavemark' && nm}
	<span class="nm" data-node-mark="wavemark">
		<span class="nm-site" class:nm-here={sites.some((x) => x.here) && nm.kind !== 'recovered'} data-stage-row={stageRow ? `${stageRow}|node` : undefined} data-stage-state={nm.approval ? 'approval' : nm.kind}>{#if nm.approval}<StatusMark state="approval" yours={nm.yours} label={nm.mark.label} />{:else}<WaveMark mark={nm.mark} />{/if}</span>
		{#if count && nm.countText}<span class="nm-count t-card-rollup tabular-nums text-fg-subtle" data-node-count>{nm.noun.charAt(0).toUpperCase() + nm.noun.slice(1)} {nm.countText}</span>{/if}
	</span>
{:else if opt === 'wavedots'}
	<span class="nm nm--dots" data-node-mark="wavedots">
		{#each dots.shown as x, i (keyOf(x, i))}<span class="nm-site" class:nm-wave={opensWave(dots.shown, i)} class:nm-here={x.here && kOf(x) !== 'recovered'} data-stage-row={stageRow ? `${stageRow}|${keyOf(x, i)}` : undefined} data-stage-state={kOf(x)}><WaveMark mark={waveMark([x], x.name ?? label)} /></span>{/each}
		{#if dots.more}<span class="nm-more t-card-rollup tabular-nums text-fg-subtle" data-node-more>+{dots.more} more</span>{/if}
	</span>
{:else}
	<span class="nm" data-node-mark="wavebar">
		<span class="nm-bar" role="img" aria-label={waveMark(sites, label).label} data-node-bar>{#each sites as x, i (keyOf(x, i))}<span class="nm-seg" class:nm-wave={opensWave(sites, i)} style="background-color: {segInk(kOf(x))}" data-stage-state={kOf(x)}></span>{/each}</span>
	</span>
{/if}

<style>
	.nm {
		display: inline-flex;
		flex: none;
		align-items: center;
		gap: 6px;
	}
	.nm--dots {
		gap: 2px;
	}
	/* AD r1: healthy is the film's small dot in every box (EnvRow--film shrinks it only in all-healthy boxes), so one state has one size */
	.nm--dots :global(svg[data-kinds='done'] path) {
		transform-box: view-box;
		transform-origin: 8px 8px;
		transform: scale(0.6);
	}
	/* AD r1: a new wave opens a wider gap, so the bar and the dots keep the wave structure the default strip showed */
	.nm--dots .nm-wave {
		margin-left: 4px;
	}
	.nm-bar .nm-wave {
		margin-left: 1px;
	}
	.nm-site {
		display: inline-flex;
		width: 16px;
		height: 16px;
		align-items: center;
		justify-content: center;
		border-radius: 9999px;
	}
	/* "you are here" (the rollout tab): the strip's own ring round the mark (EnvRow .env-site--here) */
	.nm-here {
		box-shadow: 0 0 0 1px var(--k-fg-muted);
	}
	.nm-more {
		margin-left: 4px;
	}
	/* one object: 40x6, the tag's 4px radius, 1px gaps; segments share the width, so the bar never grows with the site count */
	.nm-bar {
		display: inline-flex;
		width: 40px;
		height: 6px;
		gap: 1px;
		overflow: hidden;
		border-radius: 4px;
	}
	.nm-seg {
		flex: 1 1 0;
		min-width: 0;
	}
</style>
