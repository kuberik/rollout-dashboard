<script lang="ts">
	/**
	 * ?opt=upkeep "WHAT NEEDS FIXING ON THE PLATFORM ITSELF" (Fleet variant 4, maintenance view). ROLE: the platform owner's list. One Card,
	 * one row per cluster that needs upkeep (worst first), film rows not a spreadsheet: dot · name · the ONE thing wrong as a word, then its
	 * versions drawn as facts (kuberik from -> to with "1 minor behind", Flux with Suspended, Kubernetes against the fleet's newest), the sync lag
	 * when stale, and ONE action. The only action the data supports without a write API: copy the real Flux command (`flux resume kustomization --all`);
	 * other rows open the cluster's rollouts (no install path for the controller upgrade is in the data, so none is invented). Current clusters fold into one closing row ("16 clusters current").
	 */
	import Card from '$lib/components/Card.svelte';
	import CopyButton from '$lib/components/CopyButton.svelte';
	import WaveMark from '$lib/components/WaveMark.svelte';
	import { waveMark } from '$lib/view-models/wave-mark';
	import { href as toHref } from '$lib/paths';
	import { ToolsOutline, ChevronRightOutline } from 'flowbite-svelte-icons';
	import { agoWords } from './filter-head';
	import { clusterRows, drift, newestK8s, type ClusterRow } from './fleet-variants';
	import type { Fleet } from './fleet-model';

	let { fleet, now = Date.now() }: { fleet: Fleet; now?: number } = $props();
	const k8sTop = $derived(newestK8s(fleet));
	type Up = { r: ClusterRow; state: 'failed' | 'held'; what: string; kDrift: string | null; k8sDrift: string | null; cmd: { label: string; value: string } | null; rank: number };
	const ups = $derived(
		clusterRows(fleet)
			.map((r): Up | null => {
				const f = r.c.facts;
				const kDrift = f ? drift(f.kuberik, f.kuberikLatest) : null;
				const k8sDrift = f && k8sTop ? drift(f.k8s, k8sTop) : null;
				if (r.c.reach === 'unreachable') return { r, state: 'failed', what: 'Disconnected', kDrift, k8sDrift, cmd: null, rank: 0 };
				if (r.c.reach === 'slow') return { r, state: 'held', what: 'Slow to answer', kDrift, k8sDrift, cmd: null, rank: 1 };
				if (f?.fluxSuspended) return { r, state: 'held', what: 'Flux suspended', kDrift, k8sDrift, cmd: { label: 'Copy resume', value: 'flux resume kustomization --all -n flux-system' }, rank: 2 };
				if (kDrift) return { r, state: 'held', what: 'Controller behind', kDrift, k8sDrift, cmd: null, rank: 3 };
				if (k8sDrift) return { r, state: 'held', what: 'Kubernetes behind', kDrift, k8sDrift, cmd: null, rank: 4 };
				return null;
			})
			.filter((u): u is Up => !!u)
			.sort((a, b) => a.rank - b.rank || a.r.name.localeCompare(b.r.name))
	);
	const current = $derived(fleet.clusters.length - ups.length);
</script>

<Card icon={ToolsOutline} title="Platform upkeep" padded={false} smooth={false}>
	{#snippet rollup()}<span class="fv-cell t-card-rollup tabular-nums text-fg-muted">{#if ups.length}<span><span class="text-fg">{ups.length}</span> to fix</span><span aria-hidden="true">·</span>{/if}<span><span class="text-fg">{current}</span> current</span></span>{/snippet}
	<ul class="fv-list" data-fleet-variant="upkeep">
		{#each ups as u (u.r.name)}
			{@const f = u.r.c.facts}
			<li class="fv-row fu-row" data-fleet-upkeep={u.r.name}>
				<span class="fv-cell"><WaveMark mark={waveMark([{ state: u.state }], u.what)} /><a class="t-ui truncate text-fg fu-name" href={toHref(u.r.href)}>{u.r.name}</a></span>
				<span class="fv-cell t-card-rollup text-fg">{u.what}{#if u.r.stale}<span class="tabular-nums text-fg-muted">synced {agoWords(u.r.stale, now)}</span>{/if}</span>
				<span class="fv-cell fu-facts">
					{#if f}
						<span class="fv-cell"><span class="t-card-rollup text-fg-muted">kuberik</span><span class="t-code-sm {u.kDrift ? 'text-fg-muted' : 'text-fg'}">{f.kuberik}</span>{#if u.kDrift}<span class="text-fg-subtle" aria-hidden="true">→</span><span class="t-code-sm text-fg">{f.kuberikLatest}</span>{/if}</span>
						<span class="fv-cell"><span class="t-card-rollup text-fg-muted">Flux</span><span class="t-code-sm text-fg">{f.flux}</span></span>
						<span class="fv-cell"><span class="t-card-rollup text-fg-muted">k8s</span><span class="t-code-sm {u.k8sDrift ? 'text-fg-muted' : 'text-fg'}">{f.k8s}</span>{#if u.k8sDrift}<span class="t-card-rollup text-fg-muted">{u.k8sDrift}</span>{/if}</span>
					{/if}
				</span>
				<span class="fv-cell justify-end">{#if u.cmd}<CopyButton value={u.cmd.value} text={u.cmd.label} label="{u.cmd.label} command for {u.r.name}" size="xs" />{:else}<a class="nav-link t-ui-sm" href={toHref(u.r.href)}>Open<ChevronRightOutline class="h-3.5 w-3.5" aria-hidden="true" /></a>{/if}</span>
			</li>
		{/each}
		<li class="fv-row fu-row"><span class="fv-cell"><WaveMark mark={waveMark([{ state: 'done' }], 'current')} /><span class="t-card-rollup text-fg-muted">{current} cluster{current === 1 ? '' : 's'} current: kuberik, Flux and Kubernetes on their newest versions, connected</span></span></li>
	</ul>
</Card>

<style>
	.fu-row { grid-template-columns: minmax(9rem, 1fr) minmax(10rem, 1.2fr) minmax(0, 2.6fr) 8rem; min-height: 48px; }
	.fu-row:last-child { grid-template-columns: 1fr; }
	.fu-facts { gap: 16px; }
	.fu-name { text-decoration: none; }
	.fu-name:hover { text-decoration: underline; text-underline-offset: 3px; }
	@media (max-width: 1100px) { .fu-row { grid-template-columns: minmax(0, 1fr) auto; row-gap: 4px; padding-top: 8px; padding-bottom: 8px; } .fu-facts { grid-column: 1 / -1; flex-wrap: wrap; } }
</style>
