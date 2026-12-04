<script lang="ts">
	/**
	 * ONE CLUSTER CARD (Fleet ?opt=cards family; Luka 18:22 "rich cluster cards look great"). ROLE: a cluster as a Card whose body DRAWS its
	 * facts: the envs it hosts as a mini pipeline (env tags joined by the film's 1.5px connector, place counts) and its region, the apps that run
	 * there as an AppGlyph row with "+N" and the failing / held / moving counts, the last 24h of deploys as a 1.5px line (a red tick on an hour
	 * with a failure), and a footer: connection + last sync, Flux only when suspended, kuberik from -> to only when behind. A problem (deploys
	 * stop) gets the film's soft halo. The header opens /rollouts cluster:<name> (Card titleHref). Shared by cards and every cards-env variant.
	 * `peak` is the busiest hour on the page, so every card's line is drawn on one scale.
	 */
	import Card from '$lib/components/Card.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import AppGlyph from '$lib/components/AppGlyph.svelte';
	import WaveMark from '$lib/components/WaveMark.svelte';
	import { waveMark } from '$lib/view-models/wave-mark';
	import { href as toHref } from '$lib/paths';
	import { ServerOutline } from 'flowbite-svelte-icons';
	import { envTheme } from '../rollout-view';
	import { agoWords } from './filter-head';
	import { rowDot, type ClusterRow } from './fleet-variants';

	let { r, peak, spokes, now = Date.now() }: { r: ClusterRow; peak: number; spokes: number; now?: number } = $props();
	const GLYPHS = 6;
	const W = 240, H = 24;
	const sp = $derived.by(() => {
	const hs = r.c.hours24;
	if (!hs.length) return { d: '', fails: [] as { x: number; y: number }[], n: 0 };
	const x = (i: number) => (i / (hs.length - 1)) * (W - 4) + 2;
	const y = (n: number) => H - 2 - (n / Math.max(1, peak)) * (H - 4);
	return { d: hs.map((h, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(h.n).toFixed(1)}`).join(''), fails: hs.map((h, i) => (h.failed ? { x: x(i), y: y(h.n) } : null)).filter((p): p is { x: number; y: number } => !!p), n: hs.reduce((a, h) => a + h.n, 0) };
	});
	const c = $derived(r.c);
	const rc = $derived(r.c.reach === 'unreachable' ? { s: 'failed' as const, w: 'Disconnected' } : r.c.reach === 'slow' ? { s: 'held' as const, w: 'Slow' } : { s: 'done' as const, w: 'Connected' });
</script>

	<Card icon={ServerOutline} title={r.name} titleHref={toHref(r.href)} padded={false} smooth={false} class="fcard {r.rank === 0 ? `fcard-halo fcard-halo-${rowDot(r) === 'failed' ? 'danger' : 'held'}` : ''}">
		{#snippet rollup()}<span class="fv-cell t-card-rollup"><WaveMark mark={waveMark([{ state: rowDot(r) }], r.name)} /><span class="text-fg">{r.word}</span></span>{/snippet}
		<div class="fcard-body" data-fleet-card={r.name}>
			<!-- WHERE: the envs it hosts, in promotion order, as a mini pipeline; the region on the right -->
			<div class="fcard-line">
				<span class="fcard-pipe">
					{#if r.tier === 'hub'}<span class="t-chip fcard-hub">Hub</span><span class="t-card-rollup tabular-nums text-fg-muted">{spokes} spokes</span>{/if}
					{#each c.envs as e, i (e.tier)}{#if i}<span class="fcard-conn" aria-hidden="true"></span>{/if}<span class="fv-cell"><Chip role="env" theme={envTheme(e.tier)} label={e.tier.toUpperCase()} /><span class="t-card-rollup tabular-nums text-fg-muted">{e.places}</span></span>{/each}
				</span>
				<span class="t-code-sm text-fg-subtle">{r.region}</span>
			</div>
			<!-- WHAT: the apps that run here (glyph stack, worst first) and the states that need a look -->
			{#if c.appList.length}
				<div class="fcard-line">
					<span class="fcard-stack" aria-label="{c.appList.length} apps">
						{#each c.appList.slice(0, GLYPHS) as a (a.name)}<span class="fcard-g" title="{a.name}"><AppGlyph name={a.name} size={20} /></span>{/each}
						{#if c.appList.length > GLYPHS}<span class="t-card-rollup tabular-nums text-fg-muted fcard-more">+{c.appList.length - GLYPHS}</span>{/if}
					</span>
					<span class="fv-cell t-card-rollup tabular-nums text-fg-muted fcard-counts">
						{#if c.counts.failing}<span class="fv-cell"><WaveMark mark={waveMark([{ state: 'failed' }], 'failing')} /><span class="text-fg">{c.counts.failing}</span></span>{/if}
						{#if c.counts.held}<span class="fv-cell"><WaveMark mark={waveMark([{ state: 'held' }], 'held')} /><span class="text-fg">{c.counts.held}</span></span>{/if}
						{#if c.counts.moving}<span class="fv-cell"><WaveMark mark={waveMark([{ state: 'deploying' }], 'moving')} /><span class="text-fg">{c.counts.moving}</span></span>{/if}
						<span>{c.apps} app{c.apps === 1 ? '' : 's'}</span>
					</span>
				</div>
			{/if}
			<!-- WHEN: deploys over the last 24h, one 1.5px line; a red dot on an hour with a failure -->
			{#if r.tier !== 'hub'}
				<div class="fcard-line">
					<svg class="fcard-spark" viewBox="0 0 {W} {H}" preserveAspectRatio="none" aria-label="{sp.n} deploys in 24h">
						<line x1="0" y1={H - 2} x2={W} y2={H - 2} class="fcard-base" />
						{#if sp.n}<path d={sp.d} class="fcard-line-path" vector-effect="non-scaling-stroke" />{/if}
						{#each sp.fails as p, i (i)}<line x1={p.x} x2={p.x} y1={H - 2} y2={Math.min(p.y, H - 8)} class="fcard-fail" vector-effect="non-scaling-stroke" />{/each}
					</svg>
					<span class="t-card-rollup tabular-nums text-fg-muted fcard-n">{sp.n} deploy{sp.n === 1 ? '' : 's'} · 24h</span>
				</div>
			{/if}
		</div>
		<!-- HOW IT IS CONNECTED: one footer line; versions only when behind, Flux only when suspended -->
		<div class="fcard-foot">
			<span class="fv-cell t-card-rollup"><WaveMark mark={waveMark([{ state: rc.s }], rc.w)} /><span class="text-fg">{rc.w}</span>{#if c.lastSeen}<span class="tabular-nums text-fg-muted">synced {agoWords(c.lastSeen, now)}</span>{/if}</span>
			<span class="fv-cell">
				{#if c.facts?.fluxSuspended}<span class="fv-cell t-card-rollup"><WaveMark mark={waveMark([{ state: 'held' }], 'flux')} /><span class="text-fg">Flux suspended</span></span>{/if}
				{#if r.behind}<span class="fv-cell"><span class="t-card-rollup text-fg-muted">kuberik</span><span class="t-code-sm text-fg-muted">{r.behind}</span><span class="text-fg-subtle" aria-hidden="true">→</span><span class="t-code-sm text-fg">{c.facts?.kuberikLatest}</span></span>{/if}
			</span>
		</div>
	</Card>

<style>
	.fcard-body { display: flex; flex-direction: column; gap: 12px; padding: 16px; }
	.fcard-line { position: relative; display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 24px; min-width: 0; --sw: 100; }
	.fcard-pipe { display: inline-flex; align-items: center; gap: 0; min-width: 0; flex-wrap: wrap; row-gap: 4px; }
	.fcard-conn { width: 12px; height: 1.5px; background: var(--k-line-strong); margin: 0 4px; }
	.fcard-hub { display: inline-flex; align-items: center; height: 20px; padding: 0 6px; margin-right: 6px; border: 1px solid var(--k-line-strong); border-radius: 4px; color: var(--k-fg-muted); text-transform: uppercase; letter-spacing: 0.06em; }
	/* the glyph row: 20px AppGlyphs 4px apart (an overlap clipped the monograms), worst state first, then "+N" */
	.fcard-stack { display: inline-flex; align-items: center; min-width: 0; }
	.fcard-g { display: inline-flex; margin-left: 4px; }
	.fcard-g:first-child { margin-left: 0; }
	.fcard-more { margin-left: 8px; }
	.fcard-counts { gap: 10px; }
	.fcard-spark { flex: 1; height: 24px; min-width: 0; overflow: visible; }
	.fcard-base { stroke: var(--k-line-subtle, var(--k-line)); stroke-width: 1; }
	.fcard-line-path { fill: none; stroke: var(--k-fg-subtle); stroke-width: 1.5; stroke-linejoin: round; }
	.fcard-n { flex: none; }
	.fcard-fail { stroke: var(--k-danger-solid); stroke-width: 2; stroke-linecap: round; }
	.fcard-foot { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 40px; padding: 0 16px; border-top: 1px solid var(--k-line-subtle, var(--k-line)); flex-wrap: wrap; }
	/* the film's soft halo on a card whose deploys stop: a tinted 4px ring, the border in the state line; healthy cards stay quiet */
	:global(.fcard-halo-danger) { border-color: var(--k-danger-line) !important; box-shadow: 0 0 0 4px color-mix(in oklab, var(--k-danger-solid) 10%, transparent); }
	:global(.fcard-halo-held) { border-color: var(--k-held-line) !important; box-shadow: 0 0 0 4px color-mix(in oklab, var(--k-held-solid) 9%, transparent); }
</style>
