<script lang="ts">
	/**
	 * CLUSTER CARDS GROUPED BY ENVIRONMENT (Luka 18:22: "rich cluster cards look great. groupping by env would be great ... i want to see a plain
	 * groupping too"). ROLE: the cards page arranged as the promotion path: one section per env in
	 * promotion order (DEV, TEST, STAGING, PROD; an env whose clusters span 2+ regions is sub-grouped by region), problem cards first in each, healthy cards past 6 folded into
	 * "+N healthy" per section (constant size at 51 clusters). A cluster sits in the env it runs most places of (fleet-canvas laneOf).
	 * MODES (coordinator set, each its own ?opt=):
	 * No hub section and no hub/spoke words (Luka 18:38); a disconnected hub shows as a banner.
 *   plain  - a quiet section header: env tag · N clusters · N problems;
	 *   head   - a richer header: deploy window with countdown, gates (held) on one line, failing / moving / healthy as small dots; the header
	 *            opens /rollouts env:<tier>;
	 *   search - plain + the shared QueryBar and quick filters (Problems, Disconnected, Behind, EU / US / APAC); filtering keeps the grouping;
	 *   fleet  - head + search on one page (the default /fleet).
 *   list   - plain + a compact "Needs attention" list above (cluster · cause · since, at most 5);
	 *   lanes  - plain, each section one horizontal lane (cards in one scrolling row, constant height, "+N" at the end).
	 * The section header is the product's SectionHeader grammar drawn small (tag + meta), never a Card: the cards are the cards.
	 */
	import Chip from '$lib/components/Chip.svelte';
	import Banner from '$lib/components/Banner.svelte';
	import QuickFilters from '$lib/components/filter/QuickFilters.svelte';
	import WaveMark from '$lib/components/WaveMark.svelte';
	import QueryBar from '$lib/components/filter/QueryBar.svelte';
	import LabelControl from '$lib/components/labels/LabelControl.svelte';
	import { appliedKeys } from '$lib/labels/fleet-labels.svelte';
	import { unappliedTokens, clearUnapplied } from '../label-unapplied';
	import { clearWord as clearWordOf, appliedClauses, parseLabelClauses, withLabelParams, withoutLabelClauses, labelClausesOf, labelFacetDefs, labelUniverseOver, labelMenu, matchesLabel, labelKeyOf, valuesFromLabels, tokenKeyOf, toggleLabelValue } from '$lib/labels/labels';
	import LabelEmpty from '$lib/components/labels/LabelEmpty.svelte';
	import { waveMark, type MarkSiteState } from '$lib/view-models/wave-mark';
	import { EMPTY_QUERY, applyQuery, toggleValue, clauseOf, parseQuery, queryParams, queryString, optionsOf, type FacetDef, type FilterQuery, type Option } from '$lib/components/filter/filter-model';
	import { sourceClusterName } from '$lib/source-dashboard';
	import type { Rollout } from '../../../../types';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { href as toHref } from '$lib/paths';
	import { envTheme } from '../rollout-view';
	import { liveSource } from '$lib/components/home/sketch/fleet-source.svelte';
	import FleetClusterCard from './FleetClusterCard.svelte';
	import { windowsOfEnv } from './fleet-windows';
	import { inWords, agoWords, rolloutsFilterHref } from './filter-head';
	import { clusterRows, byTrouble, rowDot, REGION_GROUPS, TIERS, type ClusterRow } from './fleet-variants';
	import type { Fleet } from './fleet-model';

	type Mode = 'plain' | 'head' | 'search' | 'list' | 'lanes' | 'fleet';
	let { fleet, mode = 'plain', now = Date.now() }: { fleet: Fleet; mode?: Mode; now?: number } = $props();
	const KEEP = 6;
	/* ?opt=fleet (Luka 18:39 "adopt these 2"): the rich header of `head` + the query bar and quick filters of `search`, one page */
	const searching = $derived(mode === 'search' || mode === 'fleet');
	const rich = $derived(mode === 'head' || mode === 'fleet');
	const all = $derived(clusterRows(fleet).filter((r) => r.tier !== 'hub'));
	const peak = $derived(Math.max(1, ...all.flatMap((r) => r.c.hours24.map((h) => h.n))));

	/* SEARCH: the shared QueryBar over clusters; facets state / region / env; quick filters write the same clauses */
	const STATE_OF = (r: ClusterRow) => (r.c.reach !== 'ok' ? 'disconnected' : r.rank === 0 ? 'problem' : r.behind ? 'behind' : r.rank === 2 ? 'moving' : 'healthy');
	const DEFS: FacetDef<ClusterRow>[] = [
		{ key: 'state', label: 'State', of: (r) => STATE_OF(r), values: ['problem', 'disconnected', 'behind', 'in-flight', 'at-rest'] },
		{ key: 'region', label: 'Region', of: (r) => r.group, values: [...REGION_GROUPS] },
		{ key: 'env', label: 'Environment', of: (r) => r.tier }
	];
	const CLUSTER_KEYS: ReadonlySet<string> = new Set(DEFS.map((d) => d.key));
	/* the label clauses of the address join the bar's query (token key = the label key; `label.<key>` where it spells a cluster property) */
	const withLabels = (base: FilterQuery): FilterQuery => ({ ...base, clauses: [...base.clauses, ...parseLabelClauses(page.url.searchParams, CLUSTER_KEYS)] });
	/* the address of a query: the cluster properties, then the label params */
	const paramsOf = (query: FilterQuery) => withLabelParams(queryParams(page.url.searchParams, withoutLabelClauses(query, CLUSTER_KEYS), DEFS), query, CLUSTER_KEYS);
	/* the query lives in the URL (?q=&state=&region=&env=), as on rollouts r6 and /changes: a filtered view can be shared and Back undoes it */
	let q = $state<FilterQuery>(withLabels(parseQuery(page.url.searchParams, DEFS)));
	let written = '';
	$effect(() => {
		if (!searching) return;
		const next = queryString(paramsOf(q));
		const cur = page.url.search;
		if (next === cur || next === written) return;
		written = next;
		goto(`${page.url.pathname}${next}`, { replaceState: true, noScroll: true, keepFocus: true });
	});
	/* an outside navigation (Back, a pasted link) re-reads the URL */
	$effect(() => { const cur = page.url.search; if (cur !== written) { written = cur; q = withLabels(parseQuery(page.url.searchParams, DEFS)); } });
	/* LABELS (label-grouping r2, R1-DES-3 / UX-11): the label filter is a BAR TOKEN (`team:payments`) like every bar page. It is not a property of a cluster: it SCOPES the
	   rollouts these cards count (FleetGate reads the same `?label.*` and narrows the source), so the bar lists the label values from the unfiltered fleet (`options`), the
	   cluster rows ignore the clause (applyQuery has no def for it), and a cluster with no matching app is not drawn while a label filter is on. */
	/* R3 s5 (R2-UX-3): the Label menu counts what THIS page draws, CLUSTER cards (the hub and rollouts on no listed cluster are never drawn), over the unfiltered rollouts:
	   "payments, 2 clusters" = the two cards you get by picking it. Hence noun "cluster" below. */
	/* R3-QA-1: a card draws only the apps that sit in an Environment (cluster / namespace / rolloutRef, as fleet-model's siteIndex keys them), so only those rollouts count
	   toward their cluster; a rollout on no Environment (identity-svc on dev + staging) is on no card and never inflates "payments, N clusters" */
	const rolloutsOfCluster = $derived.by(() => {
		const src = liveSource();
		const drawn = new Set<string>();
		for (const e of src?.unfiltered?.environments ?? src?.environments ?? []) {
			const rn = e.spec?.rolloutRef?.name;
			if (rn) drawn.add(`${sourceClusterName(e as never)}/${e.metadata?.namespace}/${rn}`);
		}
		const m = new Map<string, Rollout[]>();
		for (const r of src?.unfiltered?.rollouts ?? src?.rollouts ?? []) {
			const n = sourceClusterName(r as never);
			if (!drawn.has(`${n}/${r.metadata?.namespace}/${r.metadata?.name}`)) continue;
			const l = m.get(n);
			if (l) l.push(r); else m.set(n, [r]);
		}
		return m;
	});
	const labelUniverse = $derived(labelUniverseOver(all, (row) => rolloutsOfCluster.get(row.name) ?? [], (r: Rollout) => r.metadata?.labels));
	/* R4-QA-2: a key an applied clause names is a facet even when no DRAWN cluster carries it (the source filters by it, so the bar must hold the clause) */
	const labelDefs = $derived(labelFacetDefs<ClusterRow>([...new Set([...labelUniverse.map((k) => k.key), ...appliedKeys()])], () => [], CLUSTER_KEYS));
	const barDefs = $derived([...DEFS, ...labelDefs]);
	/* R5-QA-2: the Label menu and the bar's suggestions are ONE list: keys and values from every drawn cluster, each count = the cluster cards kept by every other clause
	   (state / region / env / words, and the other label clauses at the rollout level, as the source narrows them) */
	const labelMenuKeys = $derived(labelMenu(labelUniverse, (tk) => {
		const read = valuesFromLabels((r: Rollout) => r.metadata?.labels);
		const others = labelClauses.filter((c) => c.key !== tk);
		const keep = (r: Rollout) => others.every((c) => matchesLabel(r, labelKeyOf(c.key, CLUSTER_KEYS), c, read));
		const base = searching ? applyQuery(all, withoutLabelClauses(q, CLUSTER_KEYS), DEFS, barText) : all;
		return labelUniverseOver(base, (row) => (rolloutsOfCluster.get(row.name) ?? []).filter(keep), (r: Rollout) => r.metadata?.labels);
	}, CLUSTER_KEYS));
	const labelOptions = (key: string): Option[] => {
		const k = labelMenuKeys.find((x) => tokenKeyOf(x.key, CLUSTER_KEYS) === key);
		const sel = clauseOf(q, key)?.values ?? [];
		return (k?.values ?? []).map((v) => ({ value: v.value, word: v.value, count: v.rows, total: v.rows, selected: sel.includes(v.value) }));
	};
	const barOptions = (key: string): Option[] => (labelDefs.some((d) => d.key === key) ? labelOptions(key) : optionsOf(all, q, DEFS, barText, key));
	const barText = (r: ClusterRow) => [r.name, r.region, r.tier, r.word];
	/* R4-QA-2: the ONE applied rule (fleet-labels): a clause applies iff the unfiltered fleet carries its key; the others are drawn as "not applied" tokens in the bar */
	const labelClauses = $derived(appliedClauses(labelClausesOf(q, CLUSTER_KEYS), appliedKeys(), CLUSTER_KEYS));
	const labelOn = $derived(labelClauses.length > 0);
	const mixedFilter = $derived(!!q.q.trim() || q.clauses.some((c) => CLUSTER_KEYS.has(c.key)));
	const toggleLabel = (key: string, value: string) => (q = toggleLabelValue(q, tokenKeyOf(key, CLUSTER_KEYS), value));
	const clearLabels = () => (q = withoutLabelClauses(q, CLUSTER_KEYS));
	/* quick filters: presets of the bar (state problem / disconnected / behind, the three regions), drawn by the shared QuickFilters */
	const QUICK: { key: string; value: string; label: string; dot?: 'failed' | 'held' }[] = [
		{ key: 'state', value: 'problem', label: 'Problems', dot: 'failed' },
		{ key: 'state', value: 'disconnected', label: 'Disconnected', dot: 'failed' },
		{ key: 'state', value: 'behind', label: 'Controller behind', dot: 'held' },
		...REGION_GROUPS.map((g) => ({ key: 'region', value: g, label: g }))
	];
	const isOn = (k: string, v: string) => !!clauseOf(q, k)?.values.includes(v);
	/* the shared chip (filter/QuickFilters.svelte, r6 + /changes): a chip whose count is 0 would only filter to nothing, so it is not drawn */
	/* R3-UX-4: the counts follow the label filter: a cluster with no matching app is not drawn, so it is not counted either */
	const countOf = (f: (typeof QUICK)[number]) => all.filter((r) => !labelOn || r.apps > 0).filter((r) => (f.key === 'state' ? (f.value === 'problem' ? r.rank === 0 : STATE_OF(r) === f.value) : r.group === f.value)).length;
	const chips = $derived(QUICK.map((f) => ({ id: `${f.key}:${f.value}`, label: f.label, count: countOf(f), active: isOn(f.key, f.value), ...(f.dot ? { lead: { dot: f.dot } } : {}) })).filter((c) => c.count > 0 || c.active));
	const pickChip = (id: string) => { const [k, v] = id.split(':'); q = toggleValue(q, k!, v!); };
	const rows = $derived((searching ? applyQuery(all, q, DEFS, barText) : all).filter((r) => !labelOn || r.apps > 0));

	/* SECTIONS: the envs in promotion order; PROD splits into its region groups */
	type Sub = { label: string | null; rows: ClusterRow[] };
	type Section = { key: string; tier: string | null; subs: Sub[]; total: number; problems: number };
	let open = $state<Set<string>>(new Set());
	const toggle = (k: string) => { const n = new Set(open); if (n.has(k)) n.delete(k); else n.add(k); open = n; };
	const sections = $derived.by(() => {
		const out: Section[] = [];
		/* no hub section (Luka 18:38 "we don't need the hub"): the page starts with the real environments; the hub stays in the model and
		   reachable through its rollouts filter, and a disconnected hub is the banner above, because without it nothing reports */
		for (const t of TIERS) {
			const rs = rows.filter((r) => r.tier === t).sort(byTrouble);
			if (!rs.length) continue;
			/* a region sub-heading only where an env's clusters span 2+ regions; one region adds nothing */
			const regions = new Set(rs.map((r) => r.group));
			const subs = regions.size > 1 ? REGION_GROUPS.map((g) => ({ label: g, rows: rs.filter((r) => r.group === g) })).filter((s) => s.rows.length) : [{ label: null, rows: rs }];
			out.push({ key: t, tier: t, subs, total: rs.length, problems: rs.filter((r) => r.rank <= 1).length });
		}
		return out;
	});
	/* every section is a full-width block, so every header rule runs the same full width (no side-by-side small sections) */
	/* FOLD per sub-group: every card that needs a look stays; healthy ones past KEEP fold */
	/* problems before the fold (fleet r1 R1-DES-1): only clusters that need a person always stay; a group with none shows 1 and folds the
	   rest, so healthy / in-flight DEV cards never push STAGING's and PROD's fires off the first screen */
	const fold = (key: string, rs: ClusterRow[]) => {
		const must = rs.filter((r) => r.rank <= 1);
		if (open.has(key)) return { shown: rs, rest: [] as ClusterRow[] };
		/* a calm group shows 2, a group with problems every problem then calm ones up to KEEP - 1; a fold never hides a single card
		   (fleet r2 R2-DES-2: a "+1" tile saves no space and hides a live cluster) */
		const limit = must.length ? Math.max(must.length, KEEP - 1) : 2;
		if (rs.length <= limit + 1) return { shown: rs, rest: [] as ClusterRow[] };
		const shown = [...must, ...rs.filter((r) => r.rank > 1)].slice(0, limit);
		return { shown, rest: rs.filter((r) => !shown.includes(r)) };
	};

	/* HEAD: per env, its window and counts from the fleet model (the same entries /rollouts filters) */
	const envOf = (t: string) => fleet.envs.find((e) => e.tier === t) ?? null;
	const windowOf = (t: string) => {
		const env = envOf(t);
		if (!env) return null;
		return windowsOfEnv(liveSource()?.schedules, fleet.clusters.filter((c) => env.clusters.includes(c.name)), t)[0] ?? null;
	};

	/* LIST: what needs a person, at most 5: cluster · cause · since */
	const attention = $derived(
		all.filter((r) => r.problems.length).sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name)).flatMap((r) => r.problems.map((p) => ({ r, p }))).slice(0, 5)
	);
	const attentionTotal = $derived(all.reduce((a, r) => a + r.problems.length, 0));
</script>

{#snippet sectionView(s: Section)}
	{@const env = s.tier ? envOf(s.tier) : null}
		<section class="fce-sec" data-fleet-section={s.key}>
			<svelte:element this={rich && s.tier ? 'a' : 'header'} href={rich && s.tier ? toHref(rolloutsFilterHref('env', s.tier)) : undefined} class="fce-head {rich && s.tier ? 'fce-headlink' : ''}">
				{#if s.tier}
					<Chip role="env" theme={envTheme(s.tier)} label={s.tier.toUpperCase()} />
				{/if}
				{#if rich && s.tier && env}
					{@const w = windowOf(s.tier)}
					{#if w}
						{@const t = inWords(w.next, now)}
						<span class="fv-cell t-card-rollup"><WaveMark mark={waveMark([{ state: w.open ? 'done' : 'held' }], w.name)} /><span class="text-fg">{w.name}</span><span class="tabular-nums text-fg-muted">{w.open ? 'open' : 'closed'}{t ? ` · ${w.open ? 'closes' : 'opens'} in ${t}` : ''}</span></span>
					{/if}
					<!-- r6's group words and counts for this env (failing, held = rules + approvals, in flight, at rest) -->
					<span class="fce-counts t-card-rollup tabular-nums text-fg-muted">
						{#if env.counts.failing}<span class="fv-cell"><WaveMark mark={waveMark([{ state: 'failed' }], 'failing')} /><span class="text-fg">{env.counts.failing}</span> failing</span>{/if}
						{#if env.counts.held + env.counts.waiting}<span class="fv-cell"><WaveMark mark={waveMark([{ state: 'held' }], 'held')} /><span class="text-fg">{env.counts.held + env.counts.waiting}</span> held</span>{/if}
						{#if env.counts.moving}<span class="fv-cell"><WaveMark mark={waveMark([{ state: 'deploying' }], 'in flight')} /><span class="text-fg">{env.counts.moving}</span> in flight</span>{/if}
						<!-- R4-UX-7: a label filter that empties a state never draws it as "0 at rest" (non-zero parts only, as every rollup); the unfiltered band is as it was -->
						{#if env.counts.rest || !labelOn}<span class="fv-cell"><WaveMark mark={waveMark([{ state: 'done' }], 'at rest')} /><span class="text-fg">{env.counts.rest}</span> at rest</span>{/if}
					</span>
				{:else}
					<span class="fce-meta t-card-rollup tabular-nums text-fg-muted"><span class="text-fg">{s.total}</span> cluster{s.total === 1 ? '' : 's'}{#if s.problems}<span aria-hidden="true">·</span><span class="fv-cell"><WaveMark mark={waveMark([{ state: s.subs.some((x) => x.rows.some((r) => r.rank === 0 && rowDot(r) === 'failed')) ? 'failed' : 'held' }], 'problems')} /><span class="text-fg">{s.problems}</span> to fix</span>{/if}</span>
				{/if}
				<span class="fce-rule" aria-hidden="true"></span>
			</svelte:element>
			{#each s.subs as sub (sub.label ?? s.key)}
				{@const k = `${s.key}-${sub.label ?? ''}`}
				{@const f = fold(k, sub.rows)}
				{#if sub.label}<div class="fce-sub t-card-rollup text-fg-muted">{sub.label}<span class="tabular-nums">{sub.rows.length}</span></div>{/if}
				<div class={mode === 'lanes' ? 'fce-lane' : 'fce-grid'} data-layout={mode === 'lanes' ? 'canvas' : 'grid'}>
					{#each f.shown as r (r.name)}<FleetClusterCard {r} {peak} {now} />{/each}
					{#if f.rest.length}
						<button type="button" class="fce-fold t-card-rollup text-fg-muted" onclick={() => toggle(k)} title={f.rest.map((r) => r.name).join(', ')}><WaveMark mark={waveMark([{ state: f.rest.every((r) => r.rank === 3) ? 'done' : 'deploying' }], 'fold')} />+{f.rest.length} {f.rest.every((r) => r.rank === 3) ? 'at rest' : 'more'}</button>
					{:else if open.has(k) && sub.rows.length > 1}
						<button type="button" class="fce-fold t-card-rollup text-fg-muted" onclick={() => toggle(k)}>Show fewer</button>
					{/if}
				</div>
			{/each}
		</section>
{/snippet}

<div class="fce" data-fleet-variant="cards-env-{mode}">
	{#if searching}
		<div class="fce-tb">
			<QueryBar notApplied={unappliedTokens(page.url.searchParams, CLUSTER_KEYS)} onclearnotapplied={(k) => clearUnapplied(k, CLUSTER_KEYS)} defs={barDefs} rows={all} text={barText} options={barOptions} query={q} onchange={(n) => (q = n)} placeholder="Search clusters, or filter by state, region, env" placeholderShort="Search or filter" label="Search and filter clusters" />
			<div class="fce-row"><QuickFilters items={chips} onpick={pickChip} label="Quick filters" />
				<div class="fce-lc"><LabelControl universe={labelMenuKeys} taken={CLUSTER_KEYS} clauses={labelClauses} ontoggle={toggleLabel} noun="cluster" phoneWord={false} /></div></div>
		</div>
	{/if}

	{#if mode === 'list' && attention.length}
		<section class="fce-attn" aria-label="Needs attention" data-fleet-attention>
			<div class="fce-attn-head"><span class="t-card-title text-fg">Needs attention</span><span class="t-card-rollup tabular-nums text-fg-muted">{attentionTotal}{attentionTotal > attention.length ? ` · ${attention.length} shown` : ''}</span></div>
			<ul class="fv-list">
				{#each attention as a (a.r.name + a.p.text)}
					<li><a class="fv-row fce-arow" href={toHref(a.r.href)}>
						<span class="fv-cell"><WaveMark mark={waveMark([{ state: a.p.state }], a.p.text)} /><span class="t-ui truncate text-fg">{a.r.name}</span></span>
						<span class="fv-cell t-card-rollup text-fg">{a.p.text}{#if a.p.detail}<span class="{a.p.mono ? 't-code-sm' : ''} tabular-nums text-fg-muted">{a.p.mono ? a.p.detail : `since ${agoWords(a.p.detail, now)}`}</span>{/if}</span>
						<span class="fv-cell justify-end">{#if a.r.tier !== 'hub'}<Chip role="env" theme={envTheme(a.r.tier)} label={a.r.tier.toUpperCase()} />{/if}</span>
					</a></li>
				{/each}
			</ul>
		</section>
	{/if}

	{#each sections as s (s.key)}
		{@render sectionView(s)}
	{:else}
		{#if labelOn}<LabelEmpty noun="cluster" clearWord={clearWordOf(labelClauses.map((c) => labelKeyOf(c.key, CLUSTER_KEYS)), mixedFilter)} onclear={() => (mixedFilter ? (q = EMPTY_QUERY) : clearLabels())} />{:else}<p class="t-card-rollup text-fg-muted">No cluster matches.</p>{/if}
	{/each}
</div>

<style>
	.fce { display: flex; flex-direction: column; gap: 32px; }
	.fce-row { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 16px; min-width: 0; }
	.fce-tb { display: flex; flex-direction: column; gap: 12px; }
	.fce-lc { margin-left: auto; min-width: 0; }
	/* phone (R1-DES-8): Label is an icon-only button at the right of the SEARCH row, never a row of its own */
	@media (max-width: 639.98px) {
		.fce-tb { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 12px 4px; }
		.fce-row { display: contents; }
		.fce-tb > :global(.qb) { grid-column: 1; grid-row: 1; }
		.fce-lc { grid-column: 2; grid-row: 1; align-self: start; margin-left: 0; }
		.fce-row > :global(.qfs) { grid-column: 1 / -1; grid-row: 2; }
	}
	.fce-sec { display: flex; flex-direction: column; gap: 12px; }
	/* the section header: tag + meta on one 28px line, then a hairline to the edge (the film's env tag over its line) */
	.fce-head { display: flex; align-items: center; gap: 12px; min-height: 28px; flex-wrap: wrap; }
	/* the whole header row is the one link into the env's rollouts (fleet r1 R1-DES-7) */
	.fce-headlink { text-decoration: none; color: inherit; border-radius: 6px; }
	.fce-headlink:hover .fce-rule { background: var(--k-line-strong); }
	.fce-headlink:focus-visible { outline: 2px solid var(--k-focus, var(--k-active-solid)); outline-offset: 4px; }
	.fce-meta, .fce-counts { display: inline-flex; align-items: center; gap: 8px; }
	.fce-counts { gap: 12px; }
	.fce-rule { flex: 1; min-width: 24px; height: 1px; background: var(--k-line); }
	.fce-sub { display: flex; align-items: center; gap: 6px; margin-top: 4px; }
	.fce-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 320px), 1fr)); gap: 16px; align-items: stretch; }
	/* lanes: one row of cards per section, scrolling sideways inside the lane only (the page never scrolls sideways) */
	.fce-lane { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(320px, 360px); gap: 16px; overflow-x: auto; padding-bottom: 4px; align-items: start; scrollbar-width: thin; }
	.fce-fold { display: flex; align-items: center; justify-content: center; gap: 6px; align-self: start; height: 64px; border: 1px dashed var(--k-line-strong); border-radius: 8px; background: transparent; cursor: pointer; }
	.fce-fold:hover { color: var(--k-fg); }
	.fce-attn { border: 1px solid var(--k-line); border-radius: 8px; background: var(--k-surface); }
	.fce-attn-head { display: flex; align-items: center; justify-content: space-between; min-height: 44px; padding: 0 16px; border-bottom: 1px solid var(--k-line); }
	.fce-arow { grid-template-columns: minmax(10rem, 14rem) minmax(0, 1fr) auto; }
	@media (max-width: 639px) { .fce-arow { grid-template-columns: minmax(0, 1fr) auto; row-gap: 2px; padding-top: 6px; padding-bottom: 6px; } .fce-arow > :nth-child(2) { grid-column: 1 / -1; grid-row: 2; white-space: normal; } }
</style>
