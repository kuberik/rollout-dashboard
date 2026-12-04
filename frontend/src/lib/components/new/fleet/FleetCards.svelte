<script lang="ts">
	/**
	 * ?opt=cards "RICH CLUSTER CARDS" (Luka 18:15 "neither fleet is good. too boring"; owner standing preference: card-led, each card a compact
	 * informative visual, no tables, no empty cubes). ROLE: every cluster as a Card (47px header: name, its one state dot + word) whose body
	 * DRAWS its facts: the envs it hosts as a mini pipeline (env tags joined by the film's 1.5px connector, place counts), the apps that run there
	 * as an AppGlyph stack with "+N" and the failing / held / moving counts beside it, the last 24h of deploys as a 1.5px sparkline (a red dot
	 * on an hour with a failure), and a footer line: connection + last sync, versions only when behind, Flux only when suspended.
	 * Problem cards (deploys stop) sort first with the film's soft halo; the rest stay quiet. Past 12 cards the healthy ones fold into one
	 * "+N healthy" tile (opens in place). The header and the card open /rollouts cluster:<name> (Card titleHref + tap-zone).
	 * REFERENCE: Railway's service cards (one card = one service, its deploy activity drawn small), the film's env pills and connector.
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
	import { clusterRows, byTrouble, rowDot, type ClusterRow } from './fleet-variants';
	import type { Fleet } from './fleet-model';

	let { fleet, now = Date.now() }: { fleet: Fleet; now?: number } = $props();
	const FOLD = 12;
	const GLYPHS = 6;
	let open = $state(false);
	const all = $derived(clusterRows(fleet).sort(byTrouble));
	const shown = $derived(open || all.length <= FOLD ? all : all.filter((r, i) => i < FOLD - 1 || r.rank < 3).slice(0, Math.max(FOLD - 1, all.filter((r) => r.rank < 3).length)));
	const folded = $derived(all.filter((r) => !shown.includes(r)));
	/* the sparkline: 24 hourly points, 1.5px line, scaled to the fleet's busiest hour so cards compare */
	const peak = $derived(Math.max(1, ...all.flatMap((r) => r.c.hours24.map((h) => h.n))));
	const W = 240, H = 24;
	const spark = (r: ClusterRow) => {
		const hs = r.c.hours24;
		if (!hs.length) return { d: '', fails: [] as { x: number; y: number }[], n: 0 };
		const x = (i: number) => (i / (hs.length - 1)) * (W - 4) + 2;
		const y = (n: number) => H - 2 - (n / peak) * (H - 4);
		return { d: hs.map((h, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(h.n).toFixed(1)}`).join(''), fails: hs.map((h, i) => (h.failed ? { x: x(i), y: y(h.n) } : null)).filter((p): p is { x: number; y: number } => !!p), n: hs.reduce((a, h) => a + h.n, 0) };
	};
	const reach = (r: ClusterRow) => (r.c.reach === 'unreachable' ? { s: 'failed' as const, w: 'Disconnected' } : r.c.reach === 'slow' ? { s: 'held' as const, w: 'Slow' } : { s: 'done' as const, w: 'Connected' });
</script>

<div class="fc-grid" data-layout="grid" data-fleet-variant="cards">
	{#each shown as r (r.name)}
		{@const sp = spark(r)}
		{@const c = r.c}
		{@const rc = reach(r)}
		<Card icon={ServerOutline} title={r.name} titleHref={toHref(r.href)} padded={false} smooth={false} class="fcard {r.rank === 0 ? `fcard-halo fcard-halo-${rowDot(r) === 'failed' ? 'danger' : 'held'}` : ''}">
			{#snippet rollup()}<span class="fv-cell t-card-rollup"><WaveMark mark={waveMark([{ state: rowDot(r) }], r.name)} /><span class="text-fg">{r.word}</span></span>{/snippet}
			<div class="fcard-body" data-fleet-card={r.name}>
				<!-- WHERE: the envs it hosts, in promotion order, as a mini pipeline; the region on the right -->
				<div class="fcard-line">
					<span class="fcard-pipe">
						{#if r.tier === 'hub'}<span class="t-chip fcard-hub">Hub</span><span class="t-card-rollup tabular-nums text-fg-muted">{fleet.clusters.length - 1} spokes</span>{/if}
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
	{/each}
	{#if folded.length}
		<button type="button" class="fcard-fold t-card-rollup text-fg-muted" onclick={() => (open = true)} title={folded.map((r) => r.name).join(', ')}><WaveMark mark={waveMark([{ state: 'done' }], 'healthy')} />+{folded.length} healthy</button>
	{/if}
</div>

<style>
	.fc-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 320px), 1fr)); gap: 16px; align-items: start; }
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
	.fcard-fold { display: flex; align-items: center; justify-content: center; gap: 6px; min-height: 64px; border: 1px dashed var(--k-line-strong); border-radius: 8px; background: transparent; cursor: pointer; }
	.fcard-fold:hover { color: var(--k-fg); }
</style>
