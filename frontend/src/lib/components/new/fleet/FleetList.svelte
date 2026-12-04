<script lang="ts">
	/**
	 * ?opt=f-list "SEARCH + PREVIEW, FOR INFRASTRUCTURE" (Fleet variant 1; lineage: rollouts r6's finder list + preview, applied to clusters).
	 * ROLE: find a cluster and see it whole without leaving the page. Left: quick filters (Disconnected, Behind, Prod, by region) over ONE list of
	 * clusters, problems first, rows 40: dot · name · env tag · region · state word · versions when behind · last sync when stale · app count.
	 * Right (>= 1440, fluid 3fr | 2fr, data-layout="aside-fluid"): the selected cluster's preview (FleetPreview: what runs, problems, windows,
	 * connection, versions) with the link into its rollouts. Below 1440 the preview follows the list. Absorbs the upkeep idea: drift is in the row.
	 * Every cluster name links to /rollouts with cluster:<name> (rolloutsFilterHref); a plain click on the row selects it.
	 */
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import Card from '$lib/components/Card.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import WaveMark from '$lib/components/WaveMark.svelte';
	import { waveMark } from '$lib/view-models/wave-mark';
	import { href as toHref } from '$lib/paths';
	import { ServerOutline } from 'flowbite-svelte-icons';
	import { envTheme } from '../rollout-view';
	import FleetPreview from './FleetPreview.svelte';
	import { agoWords } from './filter-head';
	import { clusterRows, byTrouble, rowDot, REGION_GROUPS, type ClusterRow, type RegionGroup } from './fleet-variants';
	import type { Fleet } from './fleet-model';

	let { fleet, now = Date.now() }: { fleet: Fleet; now?: number } = $props();
	type Quick = 'disconnected' | 'behind' | 'prod' | RegionGroup;
	const QUICK: { id: Quick; label: string; test: (r: ClusterRow) => boolean; dot?: 'failed' | 'held' }[] = [
		{ id: 'disconnected', label: 'Disconnected', test: (r) => r.c.reach !== 'ok', dot: 'failed' },
		{ id: 'behind', label: 'Behind', test: (r) => !!r.behind, dot: 'held' },
		{ id: 'prod', label: 'Prod', test: (r) => r.tier === 'prod' },
		...REGION_GROUPS.map((g) => ({ id: g as Quick, label: g, test: (r: ClusterRow) => r.group === g && r.tier !== 'hub' }))
	];
	const all = $derived(clusterRows(fleet).sort(byTrouble));
	const on = $derived(new Set((page.url.searchParams.get('only') ?? '').split(',').filter(Boolean) as Quick[]));
	/* ?tier= narrows to one lane (set by the maplist band's lane tags) */
	const tier = $derived(page.url.searchParams.get('tier'));
	const rows = $derived(all.filter((r) => (!tier || r.tier === tier) && [...on].every((q) => QUICK.find((x) => x.id === q)?.test(r) ?? true)));
	const sel = $derived(rows.find((r) => r.name === page.url.searchParams.get('sel')) ?? rows[0] ?? null);
	const setParam = (k: string, v: string | null) => {
		const sp = new URLSearchParams(page.url.search);
		if (v) sp.set(k, v); else sp.delete(k);
		goto(`?${sp.toString()}`, { replaceState: true, noScroll: true, keepFocus: true });
	};
	const toggle = (q: Quick) => { const n = new Set(on); if (n.has(q)) n.delete(q); else n.add(q); setParam('only', [...n].join(',') || null); };
	const pick = (e: MouseEvent, r: ClusterRow) => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return; e.preventDefault(); setParam('sel', r.name); };
	const nTrouble = $derived(all.filter((r) => r.rank <= 1).length);
</script>

<div class="flex flex-col gap-4" data-fleet-variant="f-list">
	<div class="fv-qf" role="group" aria-label="Quick filters">
		{#each QUICK as q (q.id)}
			{@const n = all.filter(q.test).length}
			<button type="button" class="fv-qc" aria-pressed={on.has(q.id)} onclick={() => toggle(q.id)} disabled={!n && !on.has(q.id)}>{#if q.dot}<WaveMark mark={waveMark([{ state: q.dot }], q.label)} />{/if}{q.label}<span class="tabular-nums">{n}</span></button>
		{/each}
	</div>
	<div class="fl-split" data-layout="aside-fluid" data-layout-reason="the selected cluster's preview beside the cluster list (different content)">
		<Card icon={ServerOutline} title="Clusters" padded={false} smooth={false}>
			{#snippet rollup()}<span class="fv-cell t-card-rollup tabular-nums text-fg-muted"><span><span class="text-fg">{rows.length}</span> of {all.length}</span>{#if nTrouble}<span aria-hidden="true">·</span><span><span class="text-fg">{nTrouble}</span> to fix</span>{/if}</span>{/snippet}
			<ul class="fv-list" data-fleet-list>
				{#each rows as r (r.name)}
					<li>
						<a href={toHref(r.href)} onclick={(e) => pick(e, r)} aria-current={sel?.name === r.name ? 'true' : undefined} class="fv-row fl-row" data-fleet-row={r.name}>
							<span class="fv-cell"><WaveMark mark={waveMark([{ state: rowDot(r) }], r.name)} /><span class="t-ui truncate text-fg">{r.name}</span></span>
							<span class="fv-cell">{#if r.tier !== 'hub'}<Chip role="env" theme={envTheme(r.tier)} label={r.tier.toUpperCase()} />{:else}<span class="t-chip fl-hub">Hub</span>{/if}</span>
							<span class="fv-cell t-code-sm text-fg-muted">{r.region}</span>
							<span class="fv-cell t-card-rollup text-fg">{r.word}{#if r.behind}<span class="t-code-sm text-fg-muted">{r.behind} → {r.c.facts?.kuberikLatest}</span>{:else if r.stale}<span class="tabular-nums text-fg-muted">{agoWords(r.stale, now)}</span>{/if}</span>
							<span class="fv-cell t-card-rollup justify-end tabular-nums text-fg-muted">{r.tier === 'hub' ? '' : `${r.apps} app${r.apps === 1 ? '' : 's'}`}</span>
						</a>
					</li>
				{:else}
					<li class="t-card-rollup px-4 py-3 text-fg-muted">No cluster matches.</li>
				{/each}
			</ul>
		</Card>
		{#if sel}<div class="min-w-0">{#key sel.name}<FleetPreview cluster={sel.c} {now} onclose={() => setParam('sel', null)} />{/key}</div>{/if}
	</div>
</div>

<style>
	.fl-split { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; align-items: start; }
	@media (min-width: 1440px) { .fl-split { grid-template-columns: minmax(0, 3fr) minmax(0, 2fr); } }
	.fl-row { grid-template-columns: minmax(9rem, 1.4fr) 5.5rem minmax(6rem, 1fr) minmax(8rem, 1.6fr) 4.5rem; }
	.fl-hub { display: inline-flex; align-items: center; height: 20px; padding: 0 6px; border: 1px solid var(--k-line-strong); border-radius: 4px; color: var(--k-fg-muted); text-transform: uppercase; letter-spacing: 0.06em; }
	@media (max-width: 639px) { .fl-row { grid-template-columns: minmax(0, 1fr) auto auto; } .fl-row > :nth-child(3), .fl-row > :nth-child(5) { display: none; } }
</style>
