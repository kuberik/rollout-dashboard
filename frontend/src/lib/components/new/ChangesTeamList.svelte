<svelte:options runes={true} />

<script lang="ts">
	/**
	 * CHANGES, EVERYONE'S (?opt=all, ?opt=team-list alias, ?opt=merged). ROLE: the one list of every change: In flight grouped by stop, then
	 * Landed, with the exact rows of ?opt=before's "Your changes" (ChangesPlumbBefore.svelte, whose markup and look this copies). No scope
	 * switch: the viewer's own changes are `author:me` in the shared search (Author facet), the same bar as Your changes. A row of somebody
	 * else's change names the person (avatar + name) in its meta line. `merged` (the page's only list): the viewer's rows are pinned first in
	 * each stop and Landed, each row carries its author avatar (the viewer's own too). Bounded: each stop and Landed fold ("N more at dev").
	 * Composition lives in changes-scope.ts (unit-tested). The row is ONE snippet (`row`) so the identity row can replace it.
	 * WHY NEW: no reference region lists everyone's changes by stop. It borrows: Card + 47px header + rollup (Home), the plumb rows of
	 * ?opt=before, QueryBar (the shared search).
 * LABELS (label-grouping, 2026-12-12): the bar also filters by the Kubernetes labels of the apps a change touches (`team:payments`, URL `?label.team=payments`; a change
 *   matches when ANY of its apps carries the value: FacetDef.many, changes-labels.ts). ONE mechanism for the whole page: the route's FleetGate `labels` applies the same URL
 *   filter to the fleet, so the failure banner, Attention, In flight and Landed all read the same narrowed fleet (a change none of whose apps remain is gone); the bar's
 *   multi-valued facet states the same rule for the rows and lets the bar show, edit and remove the tokens. A label filter SCOPES the page, so rollups never say "N of M" for it.
 *   Group (LabelControl): In flight falls into one LabelGroup per value (a change sits in each group it touches, the plumb-line stops inside, empty stops left out);
 *   Landed stays ONE card (what finished is a different list). Remembered under `kuberik.groupBy.changes`. Default (no group, no label token) = the page as it was.
	 */

	import { RocketOutline, CheckOutline, ChevronDownOutline, ChevronUpOutline, ChevronRightOutline, CodeBranchOutline } from 'flowbite-svelte-icons';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import Card from '$lib/components/Card.svelte';
	import AppGlyph from '$lib/components/AppGlyph.svelte';
	import ChangeRow from './identity/ChangeRow.svelte';
	import { changeRef, repoName } from './identity/identity';
	import SectionHeader from '$lib/components/SectionHeader.svelte';
	import { toneInk } from '$lib/view-models/state-tone';
	import StatusMark from '$lib/components/StatusMark.svelte';
	import QueryBar from '$lib/components/filter/QueryBar.svelte';
	import QuickFilters, { type QuickItem, type QuickLead } from '$lib/components/filter/QuickFilters.svelte';
	import { isFiltered, EMPTY_QUERY, type FilterQuery, queryString } from '$lib/components/filter/filter-model';
	import { parseChangeFilter, changeParams, keepChangeAuthor, changeDefsAuthor, changeText } from './changes-filter';
	import { queryParams } from '../filter/filter-model';
	import { stateWord } from './state-words';
	import { viewerLogin } from '$lib/components/home/sketch/home-data';
	import { ago, type HomeState } from './data';
	import { serviceWord, servicesByUrgency, type PlumbRow } from './changes-plumb';
	import { stateFacet, allChanges, legacyScope, withMineDefault, hasExplicitQuery, capRows, capLanded, changesRollup, STOP_CAP, LANDED_CAP, entryOfRow, entryOfLanded, PRESETS, presetActive, togglePreset, type ScopeRow, type ScopeLanded, type ScopeStop } from './changes-scope';
	import type { Svc } from './change/service-spread';
	import SkeletonBar from '$lib/components/skeleton/SkeletonBar.svelte';
	import ChangeRowSkeleton from '$lib/components/skeleton/ChangeRowSkeleton.svelte';
	import { changesLoading } from '$lib/components/home/film/loading';
	import { liveSource } from '$lib/components/home/sketch/fleet-source.svelte';
	import LabelControl from '$lib/components/labels/LabelControl.svelte';
	import LabelEmpty from '$lib/components/labels/LabelEmpty.svelte';
	import { unappliedTokens, clearUnapplied } from './label-unapplied';
	import { appliedKeys, fleetReady } from '$lib/labels/fleet-labels.svelte';
	import LabelGroup from '$lib/components/labels/LabelGroup.svelte';
	import { urlLabelKeys, labelMenu, clearWord as clearWordOf, labelKeyOf, labelClausesOf, withoutLabelClauses, appliedClauses, groupRollup, tokenKeyOf, toggleLabelValue } from '$lib/labels/labels';
	import { groupByState } from './group-by.svelte';
	import { toggleValue, removeClause } from '$lib/components/filter/filter-model';
	import { appLabelIndex, changeLabelDefs, changeLabelKeys, changeValuesOf, groupScope, CHANGE_KEYS } from './changes-labels';

	let { state: hs, merged = false, mineByDefault = false }: { state: HomeState; merged?: boolean; /** plain /changes: the ONE list opens on `author:me` (Mine is a query, not a section) when the viewer is connected to GitHub. An explicit query wins; `?all` (written when the viewer clears Mine) shows everyone. Never persisted. */ mineByDefault?: boolean } = $props();
	/* the query the list reads: the address, plus author:me when the list opens mine-first, the viewer has an identity and nothing says otherwise */
	const effective = (q: URLSearchParams): URLSearchParams => (mineByDefault ? withMineDefault(q, !!viewerLogin()) : q);
	/* LABELS (R1-QA-2 / QA-3, ONE mechanism): the QueryBar is the only label filter on this page, so the fleet source is NOT narrowed (the route mounts a plain FleetGate):
	   the app -> labels index reads the UNFILTERED rollouts, a change matches `team:x` when ANY app it touches carries the value (`many`), and `-team:x` drops it only when NONE
	   does. The key universe (what the Label and Group menus offer, and its counts) is read from the page's own rows, i.e. CHANGES (R1-UX-2: counts speak the page's noun). */
	const all = $derived(allChanges(hs));
	/* the bar's options and the quick filters' counts: every in-flight row and every landed one, unfiltered */
	const rows = $derived([...all.stops.flatMap((s) => s.rows.map(entryOfRow)), ...all.landed.map(entryOfLanded)]);
	const appLabels = $derived(appLabelIndex(liveSource()?.rollouts ?? []));
	const universe = $derived(changeLabelKeys(rows, appLabels));
	/* R2-QA-5 / R5-QA-6: until the fleet list has answered (`fleetReady`), a label key the ADDRESS names is a facet, so an edit of the bar in that window neither drops the clause
	   from the query nor leaves it in the URL unfiltered; once the fleet is known, the one applied rule decides (a key no rollout carries is a "not applied" bar token) */
	const defs = $derived([...changeDefsAuthor, ...changeLabelDefs([...new Set([...universe.map((k) => k.key), ...appliedKeys(), ...(fleetReady() ? [] : urlLabelKeys(page.url.searchParams))])], appLabels)]);
	let f = $state<FilterQuery>(parseChangeFilter(effective(page.url.searchParams), defs));
	/* Luka 2026-12-10: Landed opens the History tab with the same filter. Repo, author and words carry over; state and env presets describe
	   in-flight rows and have no History meaning, and "Landed 24h" becomes History's 24h range. */
	const historyHref = $derived.by(() => {
		const keep = { q: f.q, clauses: f.clauses.filter((c) => c.key === 'repo' || c.key === 'author') };
		const p = queryParams(new URLSearchParams(), keep, [{ key: 'repo' }, { key: 'author' }]);
		if (f.clauses.some((c) => c.key === 'landed' && c.values.includes('today'))) p.set('range', '24h');
		const qs = p.toString();
		return `/changes/shipped${qs ? `?${qs}` : ''}`;
	});
	let written = page.url.search;
	function go(params: URLSearchParams) {
		written = queryString(params);
		void goto(`${page.url.pathname}${written}${page.url.hash}`, { replaceState: true, noScroll: true, keepFocus: true });
	}
	let touched = false;
	function setFilter(next: FilterQuery) {
		touched = true;
		f = next;
		const p = changeParams(page.url.searchParams, next, defs);
		if (mineByDefault) { p.delete('all'); if (!hasExplicitQuery(p)) p.set('all', '1'); }
		go(p);
	}
	/* the viewer's identity can arrive after the list first draws (GitHub status answers late): until the viewer edits the query, the default follows it */
	$effect(() => {
		void viewerLogin();
		if (!touched) f = parseChangeFilter(effective(page.url.searchParams), defs);
	});
	$effect(() => {
		/* an old ?scope= link: mine is author:me now, team / all are the whole list */
		const legacy = legacyScope(page.url.searchParams);
		if (legacy) { if (mineByDefault && !hasExplicitQuery(legacy)) legacy.set('all', '1'); f = parseChangeFilter(effective(legacy), defs); go(legacy); return; }
		const cur = page.url.search;
		if (cur === written) return;
		written = cur;
		f = parseChangeFilter(effective(page.url.searchParams), defs);
	});
	/* LOADING (2026-12-10): the changes feed lands seconds after the fleet list. Until it does, no count, no "No changes match" and no "Nothing has landed yet": the
	   chips show a dash, the two cards keep their headers and draw rows of the same size. A failed or unconnected GitHub is not loading. */
	const pending = $derived(changesLoading());
	/* AD opts r2 #7: a preset counts what pressing it would leave (within the rest of the query) */
	/* the chips (Luka 18:37: "with icons like we did on rollouts"): the shared QuickFilters, rollouts r6's chip */
	const LEAD: Record<string, QuickLead> = { mine: { icon: 'user' }, failing: { dot: 'failed' }, waiting: { dot: 'approval' }, prod: { env: 'prod' }, today: { icon: 'check' } };
	const quick = $derived<QuickItem[]>(PRESETS.map((q) => ({ id: q.id, label: q.id === 'prod' ? '' : q.label, name: q.label, count: counts[q.id], pending, active: presetActive(f, q), lead: LEAD[q.id] })));
	const counts = $derived(Object.fromEntries(PRESETS.map((q) => [q.id, rows.filter(keepChangeAuthor(presetActive(f, q) ? f : togglePreset(f, q), defs)).length])) as Record<string, number>);
	/* R5-QA-1/2: keys and values from ALL the changes (the control never vanishes when Author: Me keeps none); each count = the changes kept by every clause but the key's own
	   (Author: Me included), the autocomplete's numbers, so the other values of a key already picked are still offered. */
	const menuUniverse = $derived(labelMenu(changeLabelKeys(rows, appLabels), (tk) => changeLabelKeys(rows.filter(keepChangeAuthor(removeClause(f, tk), defs)), appLabels), CHANGE_KEYS));
	const P = $derived(allChanges(hs, keepChangeAuthor(f, defs), { pinMine: merged }));
	const filtered = $derived(isFiltered(f));
	/* "N of M": every filter, a label token included, is the bar's, and M is the unfiltered list */
	const ofWord = $derived(isFiltered(f));
	/* LABELS: group-by is remembered per page (`kuberik.groupBy.changes`); the Label menu writes bar tokens, the bar stays the one filter source */
	const gb = groupByState('changes');
	const groupBy = $derived(gb.key);
	const setGroup = (key: string) => gb.set(key);
	const labelClauses = $derived(appliedClauses(labelClausesOf(f, CHANGE_KEYS), appliedKeys(), CHANGE_KEYS));
	/* R5-UX-3: another filter or words on too (Author: Me included) = the empty state's button clears them all and says so; label-only it names the label */
	const mixedFilter = $derived(!!f.q.trim() || f.clauses.some((c) => CHANGE_KEYS.has(c.key)));
	const clearWord = $derived(clearWordOf(labelClauses.map((c) => labelKeyOf(c.key, CHANGE_KEYS)), mixedFilter));
	const toggleLabel = (key: string, value: string) => setFilter(toggleLabelValue(f, tokenKeyOf(key, CHANGE_KEYS), value));
	const valuesOf = $derived(changeValuesOf(appLabels));
	/* a key the fleet no longer carries groups nothing */
	const groupKey = $derived(universe.some((k) => k.key === groupBy) ? groupBy : '');
	const groups = $derived(groupKey ? groupScope(P.stops, P.landed, groupKey, entryOfRow, entryOfLanded, valuesOf) : []);
	/* a group's header words (R2 s1): its in-flight changes that fail, are held, move or wait for an approval */
	/* the group header's state marks: the same StatusMark every other group header draws (R2-DES-4) */
	const rollupOf = (stops: { rows: ScopeRow[] }[]) => {
		const c = { failing: 0, held: 0, moving: 0, waiting: 0 };
		for (const r of stops.flatMap((s) => s.rows)) { const k = stateFacet(r); if (k in c) c[k as keyof typeof c]++; }
		return c;
	};
	/* the fold rows (AD opts r1 #4): one press reveals the whole stop (or Landed); "Show less" in the same place folds it back */
	let open = $state<Record<string, boolean>>({});
	const ALL = 1e6;
	const landedView = $derived(capLanded(P.landed, open['landed'] ? ALL : 0));
	const more = (k: string) => (open[k] = !open[k]);
	const foldable = (n: number, cap: number) => n > cap;
	/* the person on a row: EVERY row names its author, the viewer's own the same way (Luka 14:31: "don't treat it special", as GitHub does) */
	const showWho = (r: { mine: boolean; person: string | null }) => !!r.person;

	let opened = $state<Record<string, boolean>>({});
	$effect.pre(() => {
		const o = page.url.searchParams.get('open');
		if (!o) return;
		for (const s of P.stops) for (const r of s.rows) if ((r.key === o || `${r.repo} ${r.ref}` === o) && opened[r.key] === undefined) opened[r.key] = true;
	});
	/* an idle service (nothing moving at its stop, not done) only falls back to 'checking': it reads "In <tier>", never "Checking" (spreadOf agrees) */
	const svcWord = (x: Svc) => (x.idle && x.state === 'checking' ? `In ${x.tier}` : serviceWord(x));
	const svcInk = (x: Svc) => (x.idle && x.state === 'checking' ? 'text-fg-muted' : x.state === 'failed' && x.recovered ? 'text-fg-muted' : x.done || x.state === 'landed' ? 'text-fg-muted' : toneInk(x.state));
	const svcMark = (x: Svc) => (x.done || x.state === 'landed' || (x.idle && x.state === 'checking') ? { state: 'newest' as const } : markOf(x.state, x.tier, !!x.recovered));
	const sage = (t: number | null) => (t ? ago(new Date(t).toISOString()) : '');

	const word = (r: PlumbRow): [string, string] => {
		if (r.col === 'merged' && r.state !== 'failed') return ['Queued', 'text-fg-muted']; /* one word (glanceable rule); the group head says released */
		/* a failed change whose checks are all OK again: "Failed" in neutral ink beside the ring; failing now keeps the danger word */
		if (r.state === 'failed' && r.recovered) return [stateWord('failed', { recovered: true }) ?? 'Failed', 'text-fg-muted'];
		/* AD opts r2 #9: one state word; an approval (anyone's) is "Waiting", the quick filter's word */
		if (r.state === 'approval' || r.state === 'approval-yours') return ['Waiting', 'text-fg'];
		const w = stateWord(r.state, {});
		/* ship-feeds: a change at rest at its stop (healthy there) is "Deployed", in no hue; the stop header already names the place */
		if (!w && r.state === 'healthy') return ['Deployed', 'text-fg-muted'];
		return [w ?? 'In ' + r.col, toneInk(r.state)];
	};
	/* ship-feeds: healthy is the done dot, never the checking clock it used to fall through to */
	const markOf = (state: string, col?: string, recovered = false): { state: 'failed' | 'held' | 'deploying' | 'checking' | 'approval' | 'none' | 'newest'; tone?: 'held' | 'neutral'; recovered?: boolean } =>
		col === 'merged' && state !== 'failed' ? { state: 'none' } : state === 'healthy' ? { state: 'newest' } : state === 'failed' ? { state: 'failed', recovered } : state === 'approval-yours' ? { state: 'approval', tone: 'held' } : state === 'approval' ? { state: 'approval', tone: 'neutral' } : { state: (['failed', 'held', 'deploying', 'checking'].includes(state) ? state : 'checking') as 'failed' };
</script>

<!-- ONE snippet: the row of an in-flight change (ChangeRow: title over app · #PR · author, mark, word, age) and its per-service fold -->
{#snippet row(it: ScopeRow, ns: string)}
	{@const w = word(it)}
	{@const sv = it.services}
	<ChangeRow app={it.app ?? repoName(it.repo)} title={it.title} href={it.href} ref={changeRef({ prNumber: it.prNumber, prHref: it.refHref, commitHref: it.refHref, ref: it.ref, repo: it.repo })} author={showWho(it) ? it.login ?? it.person : null} viewerAsYou={false}
		word={w[0]} wordClass={w[1]} age={it.age} ageTitle="at this stop" class="plb-row" attrs={{ 'data-state': it.state, 'data-key': it.key }}>
		{#snippet mark()}<StatusMark {...markOf(it.state, it.col, !!it.recovered)} />{/snippet}
		{#snippet tail()}{#if it.noReleases}<span class="plb-norel" data-no-releases>{it.noReleases.toLowerCase()}</span>{/if}{#if sv}<span><button type="button" class="plb-svcs-n" data-services-count aria-expanded={!!opened[ns + it.key]} aria-controls="svcs-{ns}{it.key}" onclick={() => (opened[ns + it.key] = !opened[ns + it.key])}>{sv.length} services<ChevronDownOutline class="plb-chev h-3.5 w-3.5" aria-hidden="true" /></button></span>{/if}{/snippet}
	</ChangeRow>
	{#if sv && opened[ns + it.key]}
		<li class="plb-svcs-li">
		<ul class="plb-svcs" id="svcs-{ns}{it.key}" data-services={it.key}>
			{#each servicesByUrgency(sv) as x (x.app)}
				<li class="plb-svc" data-service={x.app}>
					<span class="plb-mark"><StatusMark {...svcMark(x)} /></span>
					<AppGlyph name={x.app} size={20} />
					<span class="plb-svc-name">{#if x.href}<a href={x.href} class="tap-link text-fg">{x.app}</a>{:else}<span class="text-fg">{x.app}</span>{/if}{#if sage(x.since)}<span class="t-meta tabular-nums text-fg-subtle">{' \u00b7 '}{sage(x.since)}</span>{/if}</span>
					<span class="plb-svc-word t-ui-sm {svcInk(x)}">{svcWord(x)}</span>
				</li>
			{/each}
		</ul>
		</li>
	{/if}
{/snippet}

{#snippet lrow(l: ScopeLanded)}
	<ChangeRow app={l.app ?? repoName(l.repo)} title={l.title} href={l.href} ref={changeRef({ prNumber: l.prNumber ?? null, prHref: l.refHref ?? null, commitHref: l.refHref ?? null, ref: l.ref, repo: l.repo })} author={showWho(l) ? l.login ?? l.person : null} viewerAsYou={false} age={l.age} class="plb-l" />
{/snippet}

{#snippet route(stops: ScopeStop[], ns: string)}
<div class="plb-cq">
	<ol class="plb-route change-rows">
		{#each stops as s (s.col)}
			{@const v = capRows(s.rows, open[ns + s.col] ? ALL : 0)}
			<li class="plb-stop" class:empty={!s.rows.length} data-stop={s.col}>
				<div class="plb-head">
					<span class="plb-node" aria-hidden="true"></span>
					{#if s.rows.length}
						<span class="t-card-title text-fg">{s.col === 'merged' ? 'released' : s.col}</span>
						<span class="t-meta tabular-nums text-fg-subtle">{s.rows.length}</span>
					{:else}
						<span class="t-ui-sm text-fg-subtle">{s.col === 'merged' ? 'released' : s.col}</span>
					{/if}
				</div>
				<ul class="plb-rows">
					{#each v.shown as it (it.key)}{@render row(it, ns)}{/each}
					{#if v.more > 0 || (open[ns + s.col] && foldable(s.rows.length, STOP_CAP))}
						<li class="plb-more-li"><button type="button" class="plb-more tap-link fold-ring" data-more={s.col} aria-expanded={!!open[ns + s.col]} onclick={() => more(ns + s.col)}>{#if open[ns + s.col]}Show less<ChevronUpOutline class="h-3.5 w-3.5" aria-hidden="true" />{:else}{v.more} more at {s.col === 'merged' ? 'released' : s.col}<ChevronDownOutline class="h-3.5 w-3.5" aria-hidden="true" />{/if}</button></li>
					{/if}
				</ul>
			</li>
		{/each}
	</ol>
</div>
{/snippet}

<div class="plb-all" data-plumb>
	<!-- R4-UX-4: while a label filter is on, the header counts what the lists draw (by everything), not the unfiltered fleet -->
	<SectionHeader film title="Changes" icon={CodeBranchOutline} rollup={pending ? [] : changesRollup(labelClauses.length ? P : all)} />
	<div class="plb-filter" data-repo-filter>
		<QueryBar strict notApplied={unappliedTokens(page.url.searchParams, CHANGE_KEYS)} onclearnotapplied={(k) => clearUnapplied(k, CHANGE_KEYS)} {rows} defs={defs} text={changeText} query={f} onchange={setFilter} placeholder="Search or filter changes" placeholderShort="Search or filter" label="Search and filter changes" hints={{ repo: 'a repository', author: 'a person, or me' }} />
		<QuickFilters items={quick} onpick={(id) => setFilter(togglePreset(f, PRESETS.find((q) => q.id === id)!))} class="plb-qf" />
		<div class="plb-lc"><LabelControl universe={menuUniverse} taken={CHANGE_KEYS} {groupBy} ongroup={setGroup} clauses={labelClauses} ontoggle={toggleLabel} noun="change" phoneWord={false} /></div>
	</div>
	<div class="plb-wrap"><div class="plb" data-layout="aside-fluid" data-layout-reason="Landed is a different list from In flight: what finished, beside what moves">
		<div class="plb-main" id="in-flight" data-group="In flight">
			{#if groupKey && !pending && P.total}
				<!-- R3-UX-5: a change that touches several teams sits in each group, so the groups cannot add up; the in-flight total stays with them. R4-DES-2: it sits UNDER the groups, on the card edge, so the first cards of both columns share one top edge -->
				<div class="plb-groups" data-label-groups>
					{#each groups.filter((g) => g.total) as g (g.group.value || '\u0000none')}
						<LabelGroup title={g.group.title} rollup={groupRollup(rollupOf(g.stops), g.total, 'change')} mark={gmark} id="chg-{g.group.value || 'none'}">
							{@render route(g.stops.filter((s) => s.rows.length), `${g.group.value || '-'}:`)}
						</LabelGroup>
					{/each}
				</div>
				<div class="mt-1 flex items-baseline gap-2" data-inflight-total><span class="t-card-title text-fg">In flight</span><span class="t-card-rollup tabular-nums text-fg-subtle" data-inflight-count>{ofWord ? `${P.total} of ${all.total}` : `${P.total} ${P.total === 1 ? 'change' : 'changes'}`}</span></div>
			{:else}
			<Card icon={RocketOutline} title="In flight" padded={false}>
				{#snippet rollup()}{#if pending}<SkeletonBar width="w-16" height="h-3.5" />{:else}<span class="t-card-rollup tabular-nums text-fg-subtle" data-inflight-count>{ofWord ? `${P.total} of ${all.total}` : `${P.total} ${P.total === 1 ? 'change' : 'changes'}`}</span>{/if}{/snippet}
				{#if pending}
					<ul class="change-rows plb-skel" aria-busy="true" aria-label="Loading changes in flight">{#each [0, 1, 2] as i (i)}<ChangeRowSkeleton title={i === 1 ? 'w-64' : 'w-80'} inset={44} />{/each}</ul>
				{:else if labelClauses.length && !P.total}
					<LabelEmpty inset noun="change" {clearWord} onclear={() => setFilter(mixedFilter ? EMPTY_QUERY : withoutLabelClauses(f, CHANGE_KEYS))} />
				{:else if filtered && !P.total}
					<div class="flex items-center justify-between gap-3 px-4 py-3" data-filter-empty>
						<p class="t-meta text-fg-subtle">No changes match this filter.</p>
						<button type="button" class="btn btn-secondary" onclick={() => setFilter(EMPTY_QUERY)} data-filter-clear>Clear filters</button>
					</div>
				{/if}
				{#if !pending && !(filtered && !P.total) && !(labelClauses.length && !P.total)}
				{@render route(P.stops, '')}
				{/if}
			</Card>
			{/if}
		</div>
		<section class="plb-side" id="landed" data-group="Landed">
			<Card icon={CheckOutline} title="Landed" padded={false}>
				{#snippet rollup()}{#if pending}<SkeletonBar width="w-16" height="h-3.5" />{:else}<span class="t-card-rollup tabular-nums text-fg-subtle" data-landed-count>{ofWord ? `${P.landed.length} of ${all.landed.length}` : `${P.landed.length} ${P.landed.length === 1 ? 'change' : 'changes'}`}</span>{/if}{/snippet}
				{#if pending}
					<ul class="plb-landed change-rows" aria-busy="true" aria-label="Loading landed changes">{#each [0, 1, 2, 3, 4] as i (i)}<ChangeRowSkeleton title={i % 2 ? 'w-56' : 'w-72'} meta="w-40" />{/each}</ul>
				{:else if P.landed.length}
					<ul class="plb-landed change-rows">
						{#each landedView.shown as l (l.key)}{@render lrow(l)}{/each}
					</ul>
					{#if landedView.more > 0 || (open['landed'] && foldable(P.landed.length, LANDED_CAP))}<button type="button" class="plb-more plb-more-l tap-link fold-ring" data-more="landed" aria-expanded={!!open['landed']} onclick={() => more('landed')}>{#if open['landed']}Show less<ChevronUpOutline class="h-3.5 w-3.5" aria-hidden="true" />{:else}{landedView.more} more landed<ChevronDownOutline class="h-3.5 w-3.5" aria-hidden="true" />{/if}</button>{/if}
				{:else if labelClauses.length}
					<LabelEmpty inset noun="change" {clearWord} onclear={() => setFilter(mixedFilter ? EMPTY_QUERY : withoutLabelClauses(f, CHANGE_KEYS))} />
				{:else}
					<p class="t-meta px-4 py-3 text-fg-subtle" data-filter-empty>{filtered ? 'No changes match this filter.' : 'Nothing has landed yet.'}</p>
				{/if}
				<a href={historyHref} class="plb-more plb-more-l tap-link fold-ring" data-landed-history>All landed changes in History<ChevronRightOutline class="h-3.5 w-3.5" aria-hidden="true" /></a>
			</Card>
		</section>
	</div></div>
</div>

{#snippet gmark(state: 'failing' | 'held' | 'moving' | 'waiting' | 'total')}<StatusMark state={state === 'failing' ? 'failed' : state === 'moving' ? 'deploying' : state === 'waiting' ? 'approval' : 'held'} />{/snippet}

<style>
	/* the bar and the quick filters share one row when it fits (as rollouts r6), the chips wrap under it when not */
	.plb-filter { min-width: 0; display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; }
	.plb-filter > :global(.qb) { flex: 1 1 320px; min-width: 0; }
	.plb-filter > :global(.plb-qf) { flex: 0 1 auto; }
	.plb-lc { flex: none; margin-left: auto; }
	/* phone (R1-DES-8): Group and Label are icon-only buttons at the right of the SEARCH row; the quick filters take the row under it (no extra row) */
	@media (max-width: 639.98px) {
		.plb-filter { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 8px 4px; }
		.plb-filter > :global(.qb) { grid-column: 1; grid-row: 1; flex: none; }
		.plb-lc { grid-column: 2; grid-row: 1; margin-left: 0; align-self: start; }
		.plb-lc :global(.lc) { gap: 0; }
		.plb-filter > :global(.plb-qf) { grid-column: 1 / -1; grid-row: 2; }
	}
	.plb-groups { display: flex; flex-direction: column; gap: 16px; min-width: 0; }
	/* the fold row: a quiet text button on the title's x (44) like the "N services" toggle, 40px tall, snaps to the row rhythm */
	.plb-more-li { grid-column: 1 / -1; list-style: none; }
	.plb-more { display: flex; align-items: center; gap: 4px; min-height: 40px; margin: 0; padding: 0 16px 0 76px; width: 100%; border: 0; background: transparent; color: var(--k-fg-muted); font-size: 13px; font-weight: 500; text-align: left; cursor: pointer; }
	.plb-more:hover { color: var(--k-fg); background: var(--k-hover); }
	.plb-more:focus-visible { outline: 2px solid var(--focus-ring-color); outline-offset: -2px; }
	.plb-more-l { padding-left: 16px; border-top: 1px solid var(--k-line); min-height: 40px; }
	@container (max-width: 560px) { .plb-more { padding-left: 36px; min-height: 44px; } .plb-more-l { padding-left: 12px; } }
	.plb-all { display: flex; flex-direction: column; gap: 12px; min-width: 0; container: plball / inline-size; }
	/* the filter ends on In flight's right edge (the 3fr track) when Landed sits beside it */
	@container plball (min-width: 1080px) { .plb-filter > :global(.qb) { max-width: calc((100% - 16px) * 3 / 5 - 12px) !important; } }
	/* r5 sidebars (Luka 2026-11-30, the side column was good): from a ~1080px body Landed is a FLUID side column beside In flight (3fr / 2fr,
	   it grows with the screen; never a fixed track). Below that it follows In flight. Two different lists, each one column. */
	.plb-wrap { container: plbwrap / inline-size; min-width: 0; }
	.plb { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; align-items: start; }
	@container plbwrap (min-width: 1080px) { .plb { grid-template-columns: minmax(0, 3fr) minmax(0, 2fr); } .plb-side { position: sticky; top: 16px; } }
	.plb-cq { container-type: inline-size; min-width: 0; }
	.plb-route { list-style: none; margin: 0; padding: 4px 0 8px; position: relative; }
	.plb-route::before { content: ''; position: absolute; left: 23.5px; top: 26px; bottom: 30px; width: 1px; background: var(--k-line); }
	.plb-stop + .plb-stop .plb-head { margin-top: 4px; }
	.plb-head { grid-column: 1 / -1; position: relative; display: flex; align-items: baseline; gap: 8px; min-height: 40px; padding: 12px 16px 4px 44px; }
	.plb-node { position: absolute; left: 20px; top: 18px; width: 8px; height: 8px; border-radius: 50%; background: var(--k-fg-muted); box-shadow: 0 0 0 4px var(--k-surface); }
	.plb-stop.empty .plb-head { min-height: 24px; padding-top: 4px; padding-bottom: 0; }
	.plb-stop.empty .plb-node { top: 10px; background: var(--k-surface); box-shadow: inset 0 0 0 1.5px var(--k-fg-disabled), 0 0 0 4px var(--k-surface); }
	/* identity: the stops and their lists are transparent to the route's ONE grid (change-rows, 36px first track for the line and its
	   nodes); a stop head and an opened fold span the whole row. Same as ChangesPlumb. */
	.plb-route.change-rows { grid-template-columns: 36px 20px minmax(0, 1fr) max-content 16px max-content max-content 8px; }
	.plb-stop, .plb-rows { display: contents; }
	.plb-svcs-li { grid-column: 1 / -1; list-style: none; }
	.plb-route :global(.plb-row) { border-top: 0; }
	.plb-mark { display: inline-flex; }
	.plb-svcs-n { white-space: nowrap; display: inline-flex; align-items: center; gap: 2px; position: relative; z-index: 2; color: var(--k-fg-muted); }
	.plb-svcs-n:hover { color: var(--k-fg); }
	.plb-svcs-n { margin-inline: 2px; }
	.plb-svcs-n:focus-visible { outline: 2px solid var(--k-active); outline-offset: 1px; border-radius: 4px; }
	.plb-svcs-n :global(.plb-chev) { transition: transform 120ms ease; }
	.plb-svcs-n[aria-expanded='true'] :global(.plb-chev) { transform: rotate(180deg); }
	/* the fold: one line per service, its mark under the title's x (44 + 16 + 12 + 20 + 12), the word on the row's right edge (one x with the rows above) */
	.plb-svcs { list-style: none; margin: 0 0 8px; padding: 0; }
	.plb-svc { display: grid; grid-template-columns: 16px 20px minmax(0, 1fr) auto; column-gap: 10px; align-items: center; min-height: 36px; padding: 0 16px 0 104px; }
	.plb-svc-name { font-size: 13px; line-height: 18px; /* the identity meta size (identity r2 #6) */ min-width: 0; overflow-wrap: anywhere; }
	.plb-svc-word { justify-self: end; white-space: nowrap; }
	/* the spread is a button (hover is not required: it is a visible control at rest on every width) */
	.plb-landed { padding: 4px 0; }
	@container (max-width: 560px) {
		.plb-route::before { left: 19.5px; }
		.plb-node { left: 16px; }
		.plb-head { padding-left: 36px; padding-right: 12px; }
		/* phone: the word goes (the mark carries the state), the title gets the room */
		.plb-route.change-rows { grid-template-columns: 28px 20px minmax(0, 1fr) 0 16px 0 max-content 8px; }
		.plb-route :global(.crow-word) { display: none; }
		.plb-svcs-n { min-height: 44px; margin: -14px 0; }
		.plb-svc { padding: 4px 12px 4px 36px; grid-template-columns: 16px 20px minmax(0, 1fr); row-gap: 0; min-height: 44px; }
		.plb-svc-word { grid-column: 3; grid-row: 2; justify-self: start; }
	}
	.plb-svcs-n :global(.plb-chev) { margin-right: -3px; }
</style>
