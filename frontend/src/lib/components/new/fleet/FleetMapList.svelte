<script lang="ts">
	/**
	 * ?opt=maplist "MAP + LIST" (coordinator spec after Luka 18:15 "neither fleet is good. too boring"; between the canvas "too much" and the
	 * list "boring"). ROLE: the shape of the fleet drawn small, the work done by the list. Top: a COMPACT TOPOLOGY BAND (~200px) taken from the
	 * canvas: the hub on the bus line, env lanes in promotion order on it (PROD split EU / US / APAC like the Progress canvas's waves), each
	 * cluster a small node (6px dot + name). Halo only on a problem (deploys stop), the deploying dot's own sweep only on a real deploy, no
	 * other motion. A lane tag filters the list to that lane (?tier=), a node selects its row (?sel=), both toggle. Below: the f-list
	 * (quick filters, the cluster list, the preview), unchanged. A column past 4 nodes folds into "+N" (constant height at 50 clusters).
	 * REFERENCE: the film's Progress canvas (tags over a line, wave heads), its deps-map node, Railway's minimap over a list.
	 */
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import Chip from '$lib/components/Chip.svelte';
	import WaveMark from '$lib/components/WaveMark.svelte';
	import { waveMark } from '$lib/view-models/wave-mark';
	import { envTheme } from '../rollout-view';
	import FleetList from './FleetList.svelte';
	import { clusterRows, byTrouble, rowDot, REGION_GROUPS, TIERS, type ClusterRow } from './fleet-variants';
	import type { Fleet } from './fleet-model';

	let { fleet, now = Date.now() }: { fleet: Fleet; now?: number } = $props();
	const PER = 4;
	const all = $derived(clusterRows(fleet));
	const hub = $derived(all.find((r) => r.tier === 'hub') ?? null);
	type Col = { key: string; tier: string; head: string | null; sub: string | null; rows: ClusterRow[]; more: number };
	const cols = $derived.by(() => {
		const out: Col[] = [];
		for (const t of TIERS) {
			const rs = all.filter((r) => r.tier === t).sort(byTrouble);
			if (!rs.length) continue;
			const groups = t === 'prod' ? REGION_GROUPS.map((g) => ({ g, rs: rs.filter((r) => r.group === g) })).filter((x) => x.rs.length) : [{ g: null, rs }];
			groups.forEach((x, i) => {
				const cut = x.rs.length > PER ? PER - 1 : PER;
				out.push({ key: `${t}-${x.g ?? ''}`, tier: t, head: i === 0 ? t : null, sub: x.g, rows: x.rs.slice(0, cut), more: x.rs.length - Math.min(cut, x.rs.length) });
			});
		}
		return out;
	});
	const tier = $derived(page.url.searchParams.get('tier'));
	const sel = $derived(page.url.searchParams.get('sel'));
	const setParams = (kv: Record<string, string | null>) => {
		const sp = new URLSearchParams(page.url.search);
		for (const [k, v] of Object.entries(kv)) if (v) sp.set(k, v); else sp.delete(k);
		goto(`?${sp.toString()}`, { replaceState: true, noScroll: true, keepFocus: true });
	};
	const halo = (r: ClusterRow) => (r.rank === 0 ? (rowDot(r) === 'failed' ? 'danger' : 'held') : null);
</script>

<div class="flex flex-col gap-4" data-fleet-variant="maplist">
	<div class="canvas-dots ml-band" data-layout="canvas" aria-label="Fleet topology">
		<span class="ml-bus" aria-hidden="true"></span>
		<div class="ml-cols" style:grid-template-columns="auto repeat({cols.length}, minmax(0, 1fr))">
			<!-- the hub: on the bus, at the left end; selecting it selects its row -->
			<div class="ml-col">
				<span class="ml-head"><span class="t-chip ml-hubtag">Hub</span></span>
				{#if hub}<button type="button" class="ml-node {sel === hub.name ? 'is-sel' : ''}" onclick={() => setParams({ sel: sel === hub.name ? null : hub.name })}><WaveMark mark={waveMark([{ state: rowDot(hub) }], hub.name)} /><span class="truncate">{hub.name}</span></button>{/if}
			</div>
			{#each cols as c (c.key)}
				<div class="ml-col" data-fleet-lane={c.key}>
					<span class="ml-head">
						{#if c.head}<button type="button" class="ml-tag" aria-pressed={tier === c.tier} aria-label="Show {c.tier} clusters" onclick={() => setParams({ tier: tier === c.tier ? null : c.tier, sel: null })}><Chip role="env" theme={envTheme(c.tier)} label={c.tier.toUpperCase()} /></button>{/if}
						{#if c.sub}<span class="t-card-rollup text-fg-muted">{c.sub}</span>{/if}
					</span>
					{#each c.rows as r (r.name)}
						<button type="button" class="ml-node {sel === r.name ? 'is-sel' : ''} {halo(r) ? `ml-halo-${halo(r)}` : ''}" title="{r.name}: {r.word}" onclick={() => setParams({ sel: sel === r.name ? null : r.name })} data-fleet-node={r.name}><WaveMark mark={waveMark([{ state: rowDot(r) }], r.name)} /><span class="truncate">{r.name}</span></button>
					{/each}
					{#if c.more}<button type="button" class="ml-node ml-more" onclick={() => setParams({ tier: c.tier, sel: null })}>+{c.more}</button>{/if}
				</div>
			{/each}
		</div>
	</div>
	<FleetList {fleet} {now} />
</div>

<style>
	/* the band: ~200px, the dotted canvas ground in a card's outline; the bus is one 1.5px line through the head row */
	.ml-band { position: relative; border: 1px solid var(--k-line); border-radius: 8px; padding: 16px; overflow: hidden; }
	.ml-bus { position: absolute; left: 16px; right: 16px; top: 26px; height: 1.5px; background: var(--k-line-strong); }
	.ml-cols { position: relative; display: grid; column-gap: 16px; align-items: start; }
	.ml-col { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
	/* the head sits ON the bus: tags and region words get the ground behind them so the line passes between, as on the Progress canvas */
	.ml-head { display: flex; align-items: center; gap: 6px; height: 20px; margin-bottom: 6px; }
	.ml-head > * { background: var(--k-ground); }
	.ml-head > span.t-card-rollup { padding: 0 4px; }
	.ml-tag { display: inline-flex; padding: 0 4px; margin-left: -4px; border-radius: 6px; cursor: pointer; }
	.ml-tag[aria-pressed='true'] { box-shadow: 0 0 0 1.5px var(--k-fg-subtle); }
	.ml-hubtag { display: inline-flex; align-items: center; height: 20px; padding: 0 6px; border: 1px solid var(--k-line-strong); border-radius: 4px; color: var(--k-fg-muted); text-transform: uppercase; letter-spacing: 0.06em; }
	/* a node: the deps-map node shrunk to one line, 28 tall, radius 6 */
	.ml-node { display: flex; align-items: center; gap: 4px; height: 28px; min-width: 0; padding: 0 8px 0 4px; border: 1px solid var(--k-line); border-radius: 6px; background: var(--k-surface); color: var(--k-fg); font-size: 12px; line-height: 16px; font-weight: 500; text-align: left; cursor: pointer; }
	.ml-node:hover { border-color: var(--k-line-strong); }
	.ml-node.is-sel { border-color: var(--k-active-line); }
	.ml-more { border-style: dashed; color: var(--k-fg-muted); padding-left: 8px; }
	/* the film's soft halo, only on a problem */
	.ml-halo-danger { border-color: var(--k-danger-line); box-shadow: 0 0 0 3px color-mix(in oklab, var(--k-danger-solid) 12%, transparent); }
	.ml-halo-held { border-color: var(--k-held-line); box-shadow: 0 0 0 3px color-mix(in oklab, var(--k-held-solid) 10%, transparent); }
	@media (max-width: 1023px) { .ml-band { overflow-x: auto; } .ml-cols { min-width: 900px; } }
</style>
