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

	let { r, peak, section = null, now = Date.now() }: { r: ClusterRow; peak: number; /** the env section the card sits in: its own env is not repeated */ section?: string | null; now?: number } = $props();
	/* one statement per fact (fleet r1 R1-DES-2/3): the pipeline only when it says more than the section; counts labelled, minus the header's */
	const pipe = $derived(!section || r.c.envs.length > 1 || r.c.envs[0]?.tier !== section);
	const others = $derived.by(() => {
		const k = r.c.counts;
		const all = [
			{ n: k.failing, word: 'failing', state: 'failed' as const },
			{ n: k.held + k.waiting, word: 'held', state: 'held' as const },
			{ n: k.moving, word: 'in flight', state: 'deploying' as const }
		].filter((o) => o.n > 0);
		return all.filter((o) => r.word !== `${o.n} ${o.word}`);
	});
	const footer = $derived(r.c.reach !== 'ok' || (!!r.c.facts?.fluxSuspended && r.word !== 'Flux suspended') || !!r.behind);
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
			<!-- WHERE: the region; the envs it hosts as a mini pipeline only when they add something (more than the section's own env) -->
			<div class="fcard-line">
				<span class="fcard-pipe">
					{#if pipe}{#each c.envs as e, i (e.tier)}{#if i}<span class="fcard-conn" aria-hidden="true"></span>{/if}<span class="fv-cell"><Chip role="env" theme={envTheme(e.tier)} label={e.tier.toUpperCase()} /><span class="t-card-rollup tabular-nums text-fg-muted">{e.places}</span></span>{/each}{/if}
					<span class="t-card-rollup text-fg-subtle {pipe ? 'fcard-region' : ''}">{r.region}</span>
				</span>
				<span class="t-card-rollup tabular-nums text-fg-muted">{c.apps} app{c.apps === 1 ? '' : 's'}</span>
			</div>
			<!-- WHAT: the apps that run here (worst first), then every other non-zero state as mark + word (the header already says the worst) -->
			{#if c.appList.length}
				<div class="fcard-line">
					<span class="fcard-stack" aria-label="{c.appList.length} apps">
						{#each c.appList.slice(0, GLYPHS) as a (a.name)}<span class="fcard-g" title="{a.name}"><AppGlyph name={a.name} size={20} /></span>{/each}
						{#if c.appList.length > GLYPHS}<span class="t-card-rollup tabular-nums text-fg-muted fcard-more">+{c.appList.length - GLYPHS}</span>{/if}
					</span>
				</div>
			{/if}
			{#if others.length}
				<div class="fcard-counts t-card-rollup tabular-nums text-fg-muted">
					{#each others as o (o.word)}<span class="fv-cell"><WaveMark mark={waveMark([{ state: o.state }], o.word)} /><span class="text-fg">{o.n}</span>{o.word}</span>{/each}
				</div>
			{/if}
			<!-- WHEN: deploys over the last 24h, one 1.5px line; a red tick on an hour with a failure -->
			<div class="fcard-line">
				<svg class="fcard-spark" viewBox="0 0 {W} {H}" preserveAspectRatio="none" aria-label="{sp.n} deploys in 24h">
					<line x1="0" y1={H - 2} x2={W} y2={H - 2} class="fcard-base" />
					{#if sp.n}<path d={sp.d} class="fcard-line-path" vector-effect="non-scaling-stroke" />{/if}
					{#each sp.fails as p, i (i)}<line x1={p.x} x2={p.x} y1={H - 2} y2={Math.min(p.y, H - 8)} class="fcard-fail" vector-effect="non-scaling-stroke" />{/each}
				</svg>
				<span class="t-card-rollup tabular-nums text-fg-muted fcard-n">{sp.n} deploy{sp.n === 1 ? '' : 's'} · 24h</span>
			</div>
		</div>
		<!-- ONLY WHEN SOMETHING IS OFF (fleet r1 R1-DES-2: "Connected · synced" on every card said nothing): connection, Flux, controller -->
		{#if footer}
			<div class="fcard-foot">
				{#if rc.s !== 'done'}<span class="fv-cell t-card-rollup"><WaveMark mark={waveMark([{ state: rc.s }], rc.w)} /><span class="text-fg">{rc.w}</span>{#if c.lastSeen}<span class="tabular-nums text-fg-muted">last seen {agoWords(c.lastSeen, now)}</span>{/if}</span>{/if}
				{#if c.facts?.fluxSuspended && r.word !== 'Flux suspended'}<span class="fv-cell t-card-rollup"><WaveMark mark={waveMark([{ state: 'held' }], 'flux')} /><span class="text-fg">Flux suspended</span></span>{/if}
				{#if r.behind}<span class="fv-cell">{#if r.word !== 'Controller behind'}<span class="t-card-rollup text-fg">Controller behind</span>{:else}<span class="t-card-rollup text-fg-muted">kuberik</span>{/if}<span class="t-code-sm text-fg-muted">{r.behind}</span><span class="text-fg-subtle" aria-hidden="true">→</span><span class="t-code-sm text-fg">{c.facts?.kuberikLatest}</span></span>{/if}
			</div>
		{/if}
	</Card>

<style>
	.fcard-body { display: flex; flex-direction: column; gap: 12px; padding: 16px; }
	.fcard-line { position: relative; display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 24px; min-width: 0; --sw: 100; }
	.fcard-pipe { display: inline-flex; align-items: center; gap: 0; min-width: 0; flex-wrap: wrap; row-gap: 4px; }
	.fcard-conn { width: 12px; height: 1.5px; background: var(--k-line-strong); margin: 0 4px; }
	/* the glyph row: 20px AppGlyphs 4px apart (an overlap clipped the monograms), worst state first, then "+N" */
	.fcard-stack { display: inline-flex; align-items: center; min-width: 0; }
	.fcard-g { display: inline-flex; margin-left: 4px; }
	.fcard-g:first-child { margin-left: 0; }
	.fcard-more { margin-left: 8px; }
	.fcard-counts { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; }
	.fcard-region { margin-left: 12px; }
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
