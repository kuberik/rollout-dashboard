<script lang="ts">
	/**
	 * FLEET PREVIEW (exp/fleet v4). ROLE: the selected cluster, opened over the canvas's right side without leaving it (Railway's service
	 * panel over its project canvas; the rollouts r6 preview's "mini overview, not a property sheet"). A Card (47px header, 16px icon,
	 * right rollup) with ONE-LINE rows at 44, in a fixed order whatever the data, so it never changes height with volume:
	 * what runs here (env tags with place counts), what moves or needs a person (at most 3 apps, dot + word), the windows, connectivity,
	 * versions. Facts the node already says (its word) are not repeated as a sentence; the rollup carries the state once.
	 * Closes on Escape, the close button, or selecting another node. No height animation (only live state changes animate).
	 */
	import Card from '$lib/components/Card.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import AppGlyph from '$lib/components/AppGlyph.svelte';
	import WaveMark from '$lib/components/WaveMark.svelte';
	import { waveMark, type MarkSiteState } from '$lib/view-models/wave-mark';
	import { href as toHref } from '$lib/paths';
	import { ServerOutline, CloseOutline, ChevronRightOutline } from 'flowbite-svelte-icons';
	import { liveSource } from '$lib/components/home/sketch/fleet-source.svelte';
	import { envTheme } from '../rollout-view';
	import { windowsOf, scheduleKey } from './fleet-windows';
	import { nodeState } from './fleet-canvas';
	import type { FleetCluster } from './fleet-model';

	let { cluster, now = Date.now(), onclose }: { cluster: FleetCluster; now?: number; onclose: () => void } = $props();
	const st = $derived(nodeState(cluster));
	const f = $derived(cluster.facts);
	/* one row per window NAME: a window that selects several envs is still one window here */
	const wins = $derived(windowsOf(liveSource()?.schedules, scheduleKey(cluster), cluster.name).filter((w, i, a) => a.findIndex((x) => x.name === w.name) === i));
	/* at most 3 apps that need a look, worst first: failing, held, deploying */
	const asks = $derived(
		[
			...cluster.named.failing.map((a) => ({ app: a, state: 'failed' as MarkSiteState, word: 'Failed' })),
			...cluster.named.held.map((a) => ({ app: a, state: 'held' as MarkSiteState, word: 'Held' })),
			...cluster.named.moving.map((a) => ({ app: a, state: 'deploying' as MarkSiteState, word: 'Deploying' }))
		].slice(0, 3)
	);
	const more = $derived(cluster.named.failing.length + cluster.named.held.length + cluster.named.moving.length - asks.length);
	const ago = (iso: string | null) => {
		if (!iso) return '';
		const s = Math.max(1, Math.round((now - Date.parse(iso)) / 1000));
		return s < 60 ? `${s}s ago` : s < 3600 ? `${Math.round(s / 60)}m ago` : `${Math.round(s / 3600)}h ago`;
	};
	const reach = $derived(cluster.reach === 'unreachable' ? { state: 'failed' as MarkSiteState, word: 'Unreachable' } : cluster.reach === 'slow' ? { state: 'held' as MarkSiteState, word: 'Slow' } : { state: 'done' as MarkSiteState, word: 'Connected' });
	$effect(() => {
		const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onclose(); };
		window.addEventListener('keydown', esc);
		return () => window.removeEventListener('keydown', esc);
	});
</script>

<div class="fp" data-fleet-preview={cluster.name}>
	<Card icon={ServerOutline} title={cluster.name} titleHref={cluster.href} padded={false} smooth={false}>
		{#snippet rollup()}<span class="flex items-center gap-1"><WaveMark mark={waveMark([{ state: st.tone }], cluster.name)} /><span class="t-card-rollup text-fg">{st.word}</span><button type="button" class="fp-x" aria-label="Close preview" onclick={onclose}><CloseOutline class="h-4 w-4" /></button></span>{/snippet}
		<dl class="fp-rows">
			<div class="fp-row"><dt class="t-meta text-fg-muted">Runs</dt><dd class="flex min-w-0 items-center gap-2">{#each cluster.envs as e (e.tier)}<span class="flex items-center gap-1"><Chip role="env" theme={envTheme(e.tier)} label={e.tier.toUpperCase()} /><span class="t-card-rollup tabular-nums text-fg">{e.places} {e.places === 1 ? 'place' : 'places'}</span></span>{:else}<span class="t-card-rollup text-fg-muted">No apps</span>{/each}</dd></div>
			{#each asks as a (a.app + a.state)}
				<div class="fp-row"><dt class="flex min-w-0 items-center gap-2"><AppGlyph name={a.app} size={20} class="shrink-0" /><span class="t-ui truncate text-fg">{a.app}</span></dt><dd class="flex items-center gap-1"><WaveMark mark={waveMark([{ state: a.state }], a.app)} /><span class="t-card-rollup text-fg">{a.word}</span></dd></div>
			{/each}
			{#if more > 0}<div class="fp-row"><dt class="t-meta text-fg-muted">+{more} more</dt><dd></dd></div>{/if}
			<div class="fp-row"><dt class="t-meta text-fg-muted">Windows</dt><dd class="flex min-w-0 items-center gap-3">{#each wins.slice(0, 2) as w (w.name + '|' + (w.env ?? ''))}<span class="flex min-w-0 items-center gap-1"><WaveMark mark={waveMark([{ state: w.open ? 'done' : 'held' }], w.name)} /><span class="t-card-rollup truncate text-fg">{w.name}</span></span>{:else}<span class="t-card-rollup text-fg-muted">None</span>{/each}</dd></div>
			<div class="fp-row"><dt class="t-meta text-fg-muted">Connection</dt><dd class="flex items-center gap-1"><WaveMark mark={waveMark([{ state: reach.state }], 'connection')} /><span class="t-card-rollup text-fg">{reach.word}</span>{#if cluster.lastSeen}<span class="t-card-rollup tabular-nums text-fg-muted">{ago(cluster.lastSeen)}</span>{/if}</dd></div>
			{#if f}
				<div class="fp-row"><dt class="t-meta text-fg-muted">kuberik</dt><dd class="flex items-center gap-1"><span class="t-code-sm {f.kuberik === f.kuberikLatest ? 'text-fg' : 'text-fg-muted'}">{f.kuberik}</span>{#if f.kuberik !== f.kuberikLatest}<span class="text-fg-subtle" aria-hidden="true">→</span><span class="t-code-sm text-fg">{f.kuberikLatest}</span>{/if}</dd></div>
				<div class="fp-row"><dt class="t-meta text-fg-muted">Kubernetes · Flux</dt><dd class="flex items-center gap-2"><span class="t-code-sm text-fg">{f.k8s}</span><span class="text-fg-disabled" aria-hidden="true">·</span><span class="t-code-sm text-fg">{f.flux}</span>{#if f.fluxSuspended}<WaveMark mark={waveMark([{ state: 'held' }], 'flux')} /><span class="t-card-rollup text-fg">Suspended</span>{/if}</dd></div>
				<div class="fp-row"><dt class="t-meta text-fg-muted">Region</dt><dd class="flex items-center gap-2"><span class="t-code-sm text-fg">{f.region}</span><span class="t-card-rollup text-fg-muted">{[f.provider, f.nodes != null ? `${f.nodes} nodes` : ''].filter(Boolean).join(' · ')}</span></dd></div>
			{/if}
		</dl>
		<div class="fp-foot"><a class="nav-link t-ui-sm" href={toHref(cluster.rolloutsHref)}>Rollouts<ChevronRightOutline class="h-3.5 w-3.5" aria-hidden="true" /></a></div>
	</Card>
</div>

<style>
	.fp { width: 100%; }
	.fp-rows { margin: 0; }
	.fp-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 44px; padding: 0 16px; border-top: 1px solid var(--k-line-subtle, var(--k-line)); }
	.fp-row:first-child { border-top: 0; }
	.fp-row dd { margin: 0; min-width: 0; }
	.fp-foot { display: flex; justify-content: flex-end; padding: 0 16px; min-height: 44px; align-items: center; border-top: 1px solid var(--k-line); }
	.fp-x { display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; margin-right: -6px; border-radius: 6px; color: var(--k-fg-muted); }
	.fp-x:hover { background: var(--k-hover, var(--k-line-subtle)); color: var(--k-fg); }
</style>
