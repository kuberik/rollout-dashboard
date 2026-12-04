<script lang="ts">
	/**
	 * CLUSTER CARDS GROUPED BY ENVIRONMENT (Luka 18:22: "rich cluster cards look great. groupping by env would be great ... i want to see a plain
	 * groupping too"). ROLE: the cards page arranged as the promotion path: the hub first in its own small section, then one section per env in
	 * promotion order (DEV, TEST, STAGING, PROD; PROD sub-grouped EU / US / APAC), problem cards first in each, healthy cards past 6 folded into
	 * "+N healthy" per section (constant size at 51 clusters). A cluster sits in the env it runs most places of (fleet-canvas laneOf).
	 * MODES (coordinator set, each its own ?opt=):
	 *   plain  - a quiet section header: env tag · N clusters · N problems;
	 *   head   - a richer header: deploy window with countdown, gates (held) on one line, failing / moving / healthy as small dots; the header
	 *            opens /rollouts env:<tier>;
	 *   search - plain + the shared QueryBar and quick filters (Problems, Disconnected, Behind, EU / US / APAC); filtering keeps the grouping;
	 *   list   - plain + a compact "Needs attention" list above (cluster · cause · since, at most 5);
	 *   lanes  - plain, each section one horizontal lane (cards in one scrolling row, constant height, "+N" at the end).
	 * The section header is the product's SectionHeader grammar drawn small (tag + meta), never a Card: the cards are the cards.
	 */
	import Chip from '$lib/components/Chip.svelte';
	import WaveMark from '$lib/components/WaveMark.svelte';
	import QueryBar from '$lib/components/filter/QueryBar.svelte';
	import { waveMark, type MarkSiteState } from '$lib/view-models/wave-mark';
	import { applyQuery, toggleValue, clauseOf, EMPTY_QUERY, type FacetDef, type FilterQuery } from '$lib/components/filter/filter-model';
	import { href as toHref } from '$lib/paths';
	import { envTheme } from '../rollout-view';
	import { liveSource } from '$lib/components/home/sketch/fleet-source.svelte';
	import FleetClusterCard from './FleetClusterCard.svelte';
	import { windowsOfEnv } from './fleet-windows';
	import { inWords, agoWords, rolloutsFilterHref } from './filter-head';
	import { clusterRows, byTrouble, rowDot, REGION_GROUPS, TIERS, type ClusterRow } from './fleet-variants';
	import type { Fleet } from './fleet-model';

	type Mode = 'plain' | 'head' | 'search' | 'list' | 'lanes';
	let { fleet, mode = 'plain', now = Date.now() }: { fleet: Fleet; mode?: Mode; now?: number } = $props();
	const KEEP = 6;
	const all = $derived(clusterRows(fleet));
	const peak = $derived(Math.max(1, ...all.flatMap((r) => r.c.hours24.map((h) => h.n))));
	const spokes = $derived(fleet.clusters.length - 1);

	/* SEARCH: the shared QueryBar over clusters; facets state / region / env; quick filters write the same clauses */
	const STATE_OF = (r: ClusterRow) => (r.c.reach !== 'ok' ? 'disconnected' : r.rank === 0 ? 'problem' : r.behind ? 'behind' : r.rank === 2 ? 'moving' : 'healthy');
	const DEFS: FacetDef<ClusterRow>[] = [
		{ key: 'state', label: 'State', of: (r) => STATE_OF(r), values: ['problem', 'disconnected', 'behind', 'moving', 'healthy'] },
		{ key: 'region', label: 'Region', of: (r) => r.group, values: [...REGION_GROUPS] },
		{ key: 'env', label: 'Environment', of: (r) => r.tier }
	];
	let q = $state<FilterQuery>(EMPTY_QUERY);
	const QUICK: { key: string; value: string; label: string; dot?: MarkSiteState }[] = [
		{ key: 'state', value: 'problem', label: 'Problems', dot: 'failed' },
		{ key: 'state', value: 'disconnected', label: 'Disconnected', dot: 'failed' },
		{ key: 'state', value: 'behind', label: 'Behind', dot: 'held' },
		...REGION_GROUPS.map((g) => ({ key: 'region', value: g, label: g }))
	];
	const isOn = (k: string, v: string) => !!clauseOf(q, k)?.values.includes(v);
	const rows = $derived(mode === 'search' ? applyQuery(all, q, DEFS, (r) => [r.name, r.region, r.tier, r.word]) : all);

	/* SECTIONS: hub, then the envs in promotion order; PROD splits into its region groups */
	type Sub = { label: string | null; rows: ClusterRow[] };
	type Section = { key: string; tier: string | null; subs: Sub[]; total: number; problems: number };
	let open = $state<Set<string>>(new Set());
	const toggle = (k: string) => { const n = new Set(open); if (n.has(k)) n.delete(k); else n.add(k); open = n; };
	const sections = $derived.by(() => {
		const out: Section[] = [];
		const hubRows = rows.filter((r) => r.tier === 'hub');
		if (hubRows.length) out.push({ key: 'hub', tier: null, subs: [{ label: null, rows: hubRows }], total: hubRows.length, problems: hubRows.filter((r) => r.rank <= 1).length });
		for (const t of TIERS) {
			const rs = rows.filter((r) => r.tier === t).sort(byTrouble);
			if (!rs.length) continue;
			const subs = t === 'prod' ? REGION_GROUPS.map((g) => ({ label: g, rows: rs.filter((r) => r.group === g) })).filter((s) => s.rows.length) : [{ label: null, rows: rs }];
			out.push({ key: t, tier: t, subs, total: rs.length, problems: rs.filter((r) => r.rank <= 1).length });
		}
		return out;
	});
	/* SMALL SECTIONS SHARE A ROW: a section of 1-2 cards (no region split) spans only its own cards in one card grid, so hub / DEV / TEST
	   sit side by side instead of each taking a full-width row of mostly ground (and the problem cards stay above the fold) */
	const small = (s: Section) => mode !== 'lanes' && s.subs.length === 1 && !s.subs[0]!.label && s.total <= 2;
	const blocks = $derived.by(() => {
		const out: { key: string; row: Section[] | null; sec: Section | null }[] = [];
		for (const sec of sections) {
			const last = out[out.length - 1];
			if (small(sec) && last?.row) last.row.push(sec);
			else if (small(sec)) out.push({ key: `row-${sec.key}`, row: [sec], sec: null });
			else out.push({ key: sec.key, row: null, sec });
		}
		return out;
	});
	/* FOLD per sub-group: every card that needs a look stays; healthy ones past KEEP fold */
	const fold = (key: string, rs: ClusterRow[]) => {
		if (open.has(key) || rs.length <= KEEP) return { shown: rs, rest: [] as ClusterRow[] };
		const must = rs.filter((r) => r.rank < 3);
		const room = Math.max(0, KEEP - 1 - must.length);
		const shown = [...must, ...rs.filter((r) => r.rank === 3).slice(0, room)];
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

{#snippet sectionView(s: Section, inRow: boolean)}
	{@const env = s.tier ? envOf(s.tier) : null}
		<section class="fce-sec" data-fleet-section={s.key} style:grid-column={inRow ? `span ${s.total}` : undefined}>
			<header class="fce-head">
				{#if s.tier}
					{#if mode === 'head'}<a class="fce-tag" href={toHref(rolloutsFilterHref('env', s.tier))} aria-label="{s.tier}: its rollouts"><Chip role="env" theme={envTheme(s.tier)} label={s.tier.toUpperCase()} /></a>{:else}<Chip role="env" theme={envTheme(s.tier)} label={s.tier.toUpperCase()} />{/if}
				{:else}<span class="t-chip fce-hub">Hub</span>{/if}
				{#if mode === 'head' && s.tier && env}
					{@const w = windowOf(s.tier)}
					{#if w}
						{@const t = inWords(w.next, now)}
						<span class="fv-cell t-card-rollup"><WaveMark mark={waveMark([{ state: w.open ? 'done' : 'held' }], w.name)} /><span class="text-fg">{w.name}</span><span class="tabular-nums text-fg-muted">{w.open ? 'open' : 'closed'}{t ? ` · ${w.open ? 'closes' : 'opens'} in ${t}` : ''}</span></span>
					{/if}
					{#if env.counts.held}<span class="fv-cell t-card-rollup"><WaveMark mark={waveMark([{ state: 'held' }], 'held')} /><span class="text-fg">{env.counts.held}</span><span class="text-fg-muted">held by rules</span></span>{/if}
					<span class="fce-counts t-card-rollup tabular-nums text-fg-muted">
						{#if env.counts.failing}<span class="fv-cell"><WaveMark mark={waveMark([{ state: 'failed' }], 'failing')} /><span class="text-fg">{env.counts.failing}</span> failing</span>{/if}
						{#if env.counts.moving + env.counts.waiting}<span class="fv-cell"><WaveMark mark={waveMark([{ state: 'deploying' }], 'moving')} /><span class="text-fg">{env.counts.moving + env.counts.waiting}</span> moving</span>{/if}
						<span class="fv-cell"><WaveMark mark={waveMark([{ state: 'done' }], 'healthy')} /><span class="text-fg">{env.counts.rest}</span> healthy</span>
					</span>
				{:else}
					<span class="fce-meta t-card-rollup tabular-nums text-fg-muted"><span class="text-fg">{s.total}</span> cluster{s.total === 1 ? '' : 's'}{#if s.problems}<span aria-hidden="true">·</span><span class="fv-cell"><WaveMark mark={waveMark([{ state: s.subs.some((x) => x.rows.some((r) => r.rank === 0 && rowDot(r) === 'failed')) ? 'failed' : 'held' }], 'problems')} /><span class="text-fg">{s.problems}</span> to fix</span>{/if}</span>
				{/if}
				<span class="fce-rule" aria-hidden="true"></span>
			</header>
			{#each s.subs as sub (sub.label ?? s.key)}
				{@const k = `${s.key}-${sub.label ?? ''}`}
				{@const f = fold(k, sub.rows)}
				{#if sub.label}<div class="fce-sub t-card-rollup text-fg-muted">{sub.label}<span class="tabular-nums">{sub.rows.length}</span></div>{/if}
				<div class={mode === 'lanes' ? 'fce-lane' : inRow ? 'fce-inrow' : 'fce-grid'} data-layout={mode === 'lanes' ? 'canvas' : 'grid'}>
					{#each f.shown as r (r.name)}<FleetClusterCard {r} {peak} {spokes} {now} />{/each}
					{#if f.rest.length}
						<button type="button" class="fce-fold t-card-rollup text-fg-muted" onclick={() => toggle(k)} title={f.rest.map((r) => r.name).join(', ')}><WaveMark mark={waveMark([{ state: f.rest.every((r) => r.rank === 3) ? 'done' : 'deploying' }], 'fold')} />+{f.rest.length} {f.rest.every((r) => r.rank === 3) ? 'healthy' : 'more'}</button>
					{:else if open.has(k) && sub.rows.length > KEEP}
						<button type="button" class="fce-fold t-card-rollup text-fg-muted" onclick={() => toggle(k)}>Show fewer</button>
					{/if}
				</div>
			{/each}
		</section>
{/snippet}

<div class="fce" data-fleet-variant="cards-env-{mode}">
	{#if mode === 'search'}
		<div class="flex flex-col gap-3">
			<QueryBar defs={DEFS} rows={all} text={(r) => [r.name, r.region, r.tier, r.word]} query={q} onchange={(n) => (q = n)} placeholder="Search clusters, or filter by state, region, env" placeholderShort="Search or filter" label="Search and filter clusters" />
			<div class="fv-qf" role="group" aria-label="Quick filters">
				{#each QUICK as f (f.key + f.value)}
					<button type="button" class="fv-qc" aria-pressed={isOn(f.key, f.value)} onclick={() => (q = toggleValue(q, f.key, f.value))}>{#if f.dot}<WaveMark mark={waveMark([{ state: f.dot }], f.label)} />{/if}{f.label}<span class="tabular-nums">{all.filter((r) => (f.key === 'state' ? STATE_OF(r) === f.value || (f.value === 'problem' && r.rank === 0) : r.group === f.value && r.tier !== 'hub')).length}</span></button>
				{/each}
			</div>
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

	{#each blocks as b (b.key)}
		{#if b.row}<div class="fce-row" data-layout="grid">{#each b.row as s (s.key)}{@render sectionView(s, true)}{/each}</div>
		{:else if b.sec}{@render sectionView(b.sec, false)}{/if}
	{:else}
		<p class="t-card-rollup text-fg-muted">No cluster matches.</p>
	{/each}
</div>

<style>
	.fce { display: flex; flex-direction: column; gap: 32px; }
	.fce-sec { display: flex; flex-direction: column; gap: 12px; }
	/* the section header: tag + meta on one 28px line, then a hairline to the edge (the film's env tag over its line) */
	.fce-head { display: flex; align-items: center; gap: 12px; min-height: 28px; flex-wrap: wrap; }
	.fce-tag { display: inline-flex; text-decoration: none; }
	.fce-hub { display: inline-flex; align-items: center; height: 20px; padding: 0 6px; border: 1px solid var(--k-line-strong); border-radius: 4px; color: var(--k-fg-muted); text-transform: uppercase; letter-spacing: 0.06em; }
	.fce-meta, .fce-counts { display: inline-flex; align-items: center; gap: 8px; }
	.fce-counts { gap: 12px; }
	.fce-rule { flex: 1; min-width: 24px; height: 1px; background: var(--k-line); }
	.fce-sub { display: flex; align-items: center; gap: 6px; margin-top: 4px; }
	.fce-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 320px), 1fr)); gap: 16px; align-items: start; }
	/* lanes: one row of cards per section, scrolling sideways inside the lane only (the page never scrolls sideways) */
	/* a row of small sections: the same card track as the grid; each section spans its own cards, its header across them */
	.fce-row { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 320px), 1fr)); gap: 16px; align-items: start; }
	.fce-inrow { display: grid; grid-template-columns: repeat(auto-fit, minmax(0, 1fr)); gap: 16px; align-items: start; }
	.fce-lane { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(320px, 360px); gap: 16px; overflow-x: auto; padding-bottom: 4px; align-items: start; scrollbar-width: thin; }
	.fce-fold { display: flex; align-items: center; justify-content: center; gap: 6px; min-height: 64px; border: 1px dashed var(--k-line-strong); border-radius: 8px; background: transparent; cursor: pointer; }
	.fce-fold:hover { color: var(--k-fg); }
	.fce-attn { border: 1px solid var(--k-line); border-radius: 8px; background: var(--k-surface); }
	.fce-attn-head { display: flex; align-items: center; justify-content: space-between; min-height: 44px; padding: 0 16px; border-bottom: 1px solid var(--k-line); }
	.fce-arow { grid-template-columns: minmax(10rem, 14rem) minmax(0, 1fr) auto; }
</style>
