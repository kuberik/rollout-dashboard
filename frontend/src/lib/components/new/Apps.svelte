<script lang="ts">
	import { oldestFirst } from '$lib/instant';
	/**
	 * APPS (/apps). The operator's question: "which app needs me first, and what runs where".
	 * Round 7's f3 is the page (Luka 2026-12-03: "apps f3 looks good but can use improvement"): four sections, never mixed, each with one
	 * order rule (apps-index `filmBands`): Failing (ONE Card, a row per app, the page's one primary Roll back) → In progress (cards, the strip
	 * is the object) → Held (one-line rows: the build, the cause, how long) → At rest (one quiet list). No coloured text: every word is
	 * neutral ink, hue lives on the marks, env badges and app glyphs (FILM-BAR §5a). `?opt=f3b` is the refinement pass awaiting Luka's OK.
	 * The old default and the options opt1/opt2, c1-c3, f1/f2 were deleted when Luka picked f3 (round 8).
	 */

	import { attentionTier } from './apps-page';
	import { cardEnvs, cardWord } from './AppCard.svelte';
	import { maskLane as masked, nodeHref, NOISY } from './apps-lane';
	import { laneOf, approvalOf } from './Footprint.svelte';
	import { apps, failureRecovered, rolledBackAt, rolledBackSince, heldCauses, type TApp, type TRow } from './data';
	import { runwayRow, rowAction, actionHref, actionLabel } from './rollout-view';
	import AppTile, { type TileLine, type TileFailure, type TileAction } from './apps/AppTile.svelte';
	import { keyOfWord, primaryRollbackIndex, dropWhere, holdKindIndex, filmBands, heldGroupOf, heldGroups, targetWords, type OrderFacts } from './apps/apps-index';
	import AppLine from './apps/AppLine.svelte';
	import MarkDot from './apps/MarkDot.svelte';
	import AppsRefined, { type RefinedPage, type RefinedApp, type HeldGroup } from './apps/AppsRefined.svelte';
	import Card from '$lib/components/Card.svelte';
	import { causeText, type CausePart } from '$lib/view-models/gate-label';
	import { TIER_ORDER } from '$lib/view-models/promotion-lanes';
	import type { CardWord } from './AppCard.svelte';
	import { page } from '$app/state';
	import { formatTimeAgoCompact } from '$lib/utils';
	import type { PageProps } from './pages';
	import { createQuery } from '@tanstack/svelte-query';
	import { rolloutsListQueryOptions } from '$lib/api/rollouts';
	import { pollWhenHealthy } from '$lib/api/errors';
	import { buildRolloutCards } from '$lib/rollout-cards';
	import { buildLanes, type Lane, type LaneNode, type Tier } from '$lib/view-models/promotion-lanes';
	import { buildGateContext } from '$lib/view-models/blocking-story';
	import { buildRolloutGraph, contractHoldsForRollout } from '$lib/view-models/dependency-graph';
	import { compareEnvironmentNames } from '$lib/env-order';
	import { now } from '$lib/stores/time';
	import type { Rollout, Environment, RolloutDependency } from '../../../types';
	import LabelChips from './LabelChips.svelte';
	import LabelControl from '$lib/components/labels/LabelControl.svelte';
	import LabelGroup from '$lib/components/labels/LabelGroup.svelte';
	import { groupByState } from './group-by.svelte';
	import { groupApps, appLabelUniverse, appLabelMenu, liveGroupKey, clausesOfParams, toggleLabelParam, clearLabelParam } from './label-page';
	import { clearWord as clearWordOf, urlLabelKeys, filterByLabelParams, valuesFromLabels, groupRollup, unappliedClauses } from '$lib/labels/labels';
	import { appliedKeys, fleetReady } from '$lib/labels/fleet-labels.svelte';
	import LabelEmpty from '$lib/components/labels/LabelEmpty.svelte';
	import StatusMark from '$lib/components/StatusMark.svelte';
	import { liveSource } from '$lib/components/home/sketch/fleet-source.svelte';
	import { withSource, homeModel } from '$lib/components/home/sketch/home-data';
	import { tryShellChrome } from '$lib/shell-chrome.svelte';
	import { goto } from '$app/navigation';
	import { queryString } from '$lib/components/filter/filter-model';

	let { state: scenario }: PageProps = $props();

	const A = $derived(apps(scenario));
	const built = $derived(new Map(A.items.map((a) => [a.app, laneOf(a, A.R.c.m as never, A.R.c.events as never)])));
	/**
	 * G1/W4 — the needs band: data.ts's own needs group in its one urgency order (lead first), then every other app that
	 * waits for a person's approval anywhere (derived from Rollouts' Waiting-for-approval rows, oldest wait first).
	 * Attention = failing OR waiting for approval, as Rollouts' group counts it.
	 */
	/** C1 — the rows of Rollouts' Waiting-for-approval group for this state: the only source of an approval sentence, place words and age */
	const approvals = $derived((A.R.groups.find((g) => g.key === 'approval')?.rows ?? []) as TRow[]);
	const needs = $derived.by(() => {
		const base = (A.groups.find((g) => g.key === 'needs')?.rows ?? []) as TApp[];
		const have = new Set(base.map((a) => a.app));
		const extra = A.items.filter((a) => !have.has(a.app) && approvalOf(a, approvals)).sort((p, q) => oldestFirst(p.since, q.since) || p.app.localeCompare(q.app));
		const all = [...base, ...extra];
		/* C4 — one urgency rule: Rollouts' lead (its Runway's subject) leads the band when its app is in it … */
		const lead = runwayRow(A.R.rows)?.app;
		const i = all.findIndex((a) => a.app === lead);
		const ordered = i > 0 ? [all[i], ...all.slice(0, i), ...all.slice(i + 1)] : all;
		/* … L3 — one ordering rule: an item the viewer can act on (Approve, Roll back) leads before one they cannot (stable) */
		const can = (a: TApp) => !!a.row && !!rowAction(a.row) || !!approvalOf(a, approvals) && !!rowAction(approvalOf(a, approvals)!.row);
		const out = [...ordered.filter(can), ...ordered.filter((a) => !can(a))];
		/* apps-11 AS5 — ONE lead rule: the lead is the thing the rollup names. When nothing fails, the rollup says "N waiting for approval", so the lead is the first app that waits on a person
		   (its banner carries the ask + Review approval); an app whose place is only CHECKING leads solely when nothing waits on a person. */
		/* apps-12 AT2: an app is "waiting" ONLY when one of its cells says Waiting; the lead is the first failing app, else the first app a cell says is Waiting (one an actionable viewer can approve first), else the rest (Checking) */
		/* a failing-now app outranks a recovered one (its checks are OK again), which outranks the approvals */
		const rank = (a: TApp) => attentionTier(worst(a), !!a.row?.failure?.recovered);
		const mine = (a: TApp) => { const r = approvalOf(a, approvals)?.row ?? a.row; return !!r && !!rowAction(r); };
		return [...out].sort((a, b) => rank(a) - rank(b) || (rank(a) === 2 ? Number(mine(b)) - Number(mine(a)) : 0));
		return out;
	});
	/* apps-12 AT2: 'approval' = a cell of the app says Waiting (its place is awaiting a person's approval); an approval queued behind a check is 'checking' */
	const waitsCell = (a: TApp) => a.placeList.some((p) => p.state === 'awaiting-approval');
	const worst = (a: TApp) => (a.glyph === 'failed' && a.group === 'needs' ? 'failed' : waitsCell(a) ? 'approval' : approvalOf(a, approvals) || a.group === 'needs' ? 'checking' : 'other');
	/** ship lane "apps": the card's ONE word decides its section, so a section never says one thing while its card says another (a Held app is never At rest) */
	const cardOf = $derived(new Map(A.items.map((a) => { const lane = laneFor(a, needs.some((n) => n.app === a.app)); const rec = (n: LaneNode) => failureRecovered(nodeHref(n)); return [a.app, { envs: cardEnvs(lane, rec, nodeHref), word: cardWord(lane, rec, (n) => rolledBackAt(nodeHref(n))) }]; })));
	const wordOf = (a: TApp) => cardOf.get(a.app)?.word.word ?? '';
	/**
	 * L1 — the strip IS the tab's: the same fleet list the rollout Overview reads (`rolloutsListQueryOptions`), the same
	 * `buildRolloutCards` (gate context + contract holds) and `buildLanes`, so a node's state and its "N builds behind"
	 * are the Overview's own. Until the list answers (or for an app it does not carry) the model-built lane stands in.
	 * TODO(truth): the Overview also folds the open rollout's own gates + schedules into the gate context; those are per-tab queries.
	 */
	const listQuery = createQuery(() => rolloutsListQueryOptions({ options: { refetchInterval: pollWhenHealthy(15000, 300_000) } }));
	const realLanes = $derived.by(() => {
		const d = listQuery.data;
		if (!d?.rollouts?.items?.length) return new Map<string, Lane>();
		/* the page's own list answers unfiltered: the URL's label filter (FleetGate `labels`) narrows it here too, same labels.ts helper */
		const rollouts = filterByLabelParams(d.rollouts.items as Rollout[], new URLSearchParams(page.url.search), valuesFromLabels((r: Rollout) => r.metadata?.labels), new Set(), appliedKeys());
		const envs = (d.environments?.items ?? []) as Environment[];
		const gates = buildGateContext({ environments: d.environments ? { items: envs } : null, rolloutDependencies: d.rolloutDependencies ?? null, rollouts, rolloutGates: null });
		const net = buildRolloutGraph({
			rollouts, environments: envs, dependencies: (d.rolloutDependencies?.items ?? []) as RolloutDependency[],
			envOrder: [...new Set(envs.map((e) => e.spec?.environment).filter(Boolean) as string[])].sort(compareEnvironmentNames), gates
		});
		const cards = buildRolloutCards(rollouts, envs, $now, gates, (r) => contractHoldsForRollout(net, r));
		return new Map(buildLanes(cards).map((l) => [l.app, l]));
	});
	/**
	 * A1 — the strip's states are the SAME scenario-masked row states the pill uses (`TApp.placeList`, from rows(state)),
	 * never the raw health the list query carries: a node whose masked place is not failing/held/moving is drawn neutral
	 * (newest, or behind when it lags), a node whose masked place is in a state takes that state. The lead is re-picked.
	 */
	/**
	 * r6 P3 — ONE tinted cell per strip, and it is the focus place (the place the tile's state lives in: its approval row, else its
	 * worst row). PromotionLane tints only `lane.lead`, so the lead is handed the focus node; a focus in a prod SET has no node tint
	 * (the squares carry it) and a quiet app has none.
	 */
	const focusHref = (a: TApp, attention: boolean) => (attention && a.group !== 'needs' ? approvalOf(a, approvals)?.row : null)?.href ?? a.row?.href ?? null;
	function refocus(lane: Lane, href: string | null): Lane {
		const hit = href ? [...lane.stages, ...lane.prod].find((n) => nodeHref(n) === href) : null;
		const set = lane.prod.length > 1;
		/* every other cell keeps its state: outline + word (owner §6) */
		/* owner §6 (2026-11-02): every cell keeps its own state (the strip draws non-lead cells as outlines only, as the tab does) */
		const calmer = (n: LaneNode): LaneNode => n;
		const stages = lane.stages.map(calmer);
		const prod = set ? lane.prod : lane.prod.map(calmer);
		const byTier: Lane['byTier'] = {};
		for (const [t, ns] of Object.entries(lane.byTier)) byTier[t as Tier] = t === 'prod' ? prod : stages.filter((n) => n.tier === t);
		const lead = hit && NOISY.has(hit.state) && !(hit.tier === 'prod' && set) ? [...stages, ...prod].find((n) => nodeHref(n) === href) ?? null : null;
		return { ...lane, byTier, stages, prod, lead, state: lead?.state ?? lane.state };
	}
	const laneFor = (a: TApp, attention = false) => { const l = realLanes.get(a.app); return refocus(l ? masked(a, l) : built.get(a.app)!.lane, a.group === 'quiet' && !/^Ready to promote/.test(a.fact) ? null : focusHref(a, attention)); };
	const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
	type Rollup = (string | { text: string; ink?: 'danger' | 'held'; fold?: boolean })[];

	/* ── /apps is round 7's f3 (Luka 2026-12-03 picked it: "apps f3 looks good but can use improvement"). ?opt=f3b is the refinement pass,
	   shown beside it until Luka OKs it; every other option (the old default, opt1/opt2, c1-c3, f1/f2) is deleted. ── */
	const opt = $derived(page.url.searchParams.get('opt'));
	const refined = $derived(opt === 'f3b' || opt === 'f3c');
	type Tile = { a: TApp; word: CardWord; lane: Lane; line: TileLine | null; failure: TileFailure | null; action: TileAction | null; build: string | null };
	/** the build a calm app runs: its production place's, else its furthest place's */
	const runsOf = (a: TApp) => (a.placeList.find((p) => p.tier === 'prod' && p.version) ?? [...a.placeList].reverse().find((p) => p.version))?.version ?? a.newest;
	/** the card's one content line: the build moving and where to; a hold's cause rides after the state word (AppTile) */
	/** the pill strip names production "prod": the line uses the strip's own word for the same place */
	const placeWord = (w: string | null | undefined) => (w === 'production' ? 'prod' : w);
	/** r5: what kind of thing holds each held place (a window, a provider, a check), so the card draws it (AppTile) */
	const holdKinds = $derived(holdKindIndex(heldCauses(scenario)));
	function lineOf(a: TApp, w: string): TileLine | null {
		const k = keyOfWord(w), r = a.row;
		if (k === 'rolledBack') {
			const p = a.placeList.find((x) => x.rolledBack);
			return p ? { build: p.version, where: placeWord(p.label || p.env), struck: a.newest && a.newest !== p.version ? a.newest : null } : null;
		}
		if (!r) return null;
		if (k === 'held' || k === 'approval') {
			const cause = dropWhere(a.factCause, r.where);
			const lead = typeof cause[0] === 'string' && cause[0].startsWith(w + ' ') ? [cause[0].slice(w.length + 1), ...cause.slice(1)] : null;
			return { build: a.newest ?? r.version, where: placeWord(r.where), cause: lead, causeKind: lead ? (holdKinds.get(r.href) ?? null) : null };
		}
		return { build: r.version, where: placeWord(r.where) };
	}
	function failureOf(a: TApp): TileFailure | null {
		const r = a.row, f = r?.failure;
		if (!r || !f) return null;
		const msg = f.check && r.cause?.startsWith(f.check + ': ') ? r.cause.slice(f.check.length + 2) : (f.message?.split(/;\s/)[0] ?? null);
		return { check: f.check, message: msg, since: r.since, change: r.change ? { build: r.version, title: r.change.title, ref: r.change.ref, who: r.change.who } : null };
	}
	/** a tier's distance from users: prod 0, then staging, test, dev; a tier we do not know sorts after them */
	const tierRank = (t: string | null | undefined) => { const i = TIER_ORDER.filter((x) => x !== 'other').reverse().indexOf(t as never); return i < 0 ? 8 : i; };
	function factsOf(a: TApp): OrderFacts {
		const w = wordOf(a);
		const at = keyOfWord(w) === 'rolledBack' ? a.placeList.find((p) => p.rolledBack) : a.placeList.find((p) => p.href === a.row?.href);
		const live = a.placeList.filter((p) => p.currency !== 'none' && p.version);
		const cause = lineOf(a, w)?.cause;
		return { app: a.app, word: w, since: a.row?.since ?? null, last: built.get(a.app)?.last ?? null, tier: tierRank(at?.tier),
			reach: live.length ? Math.min(...live.map((p) => tierRank(p.tier))) : 9, cause: cause?.length ? causeText(cause) : null };
	}
	function mk(a: TApp): Tile {
			const c = cardOf.get(a.app)!;
			const w = c.word.word;
			const act = a.row && keyOfWord(w) === 'failed' ? rowAction(a.row) : null;
			return { a, word: c.word, lane: laneFor(a, needs.some((n) => n.app === a.app)), line: lineOf(a, w), failure: keyOfWord(w) === 'failed' ? failureOf(a) : null,
				action: act?.kind === 'rollback' ? { href: actionHref(act), label: actionLabel(act), primary: false } : null, build: runsOf(a) };
	}
	/** how long an app has been in its state: a rollback's own time, else its row's since */
	const sinceOf = (a: TApp): string | null => {
		if (keyOfWord(wordOf(a)) === 'rolledBack') { const p = a.placeList.find((x) => x.rolledBack); return p ? rolledBackSince(p.href) : null; }
		return a.row?.since ?? null;
	};
	const F = $derived.by(() => {
		const b = filmBands(A.items, (a) => ({ ...factsOf(a), since: sinceOf(a) }));
		const failing = b.failing.map(mk);
		const p = primaryRollbackIndex(failing);
		if (p >= 0) failing[p] = { ...failing[p], action: { ...failing[p].action!, primary: true } };
		const age = (a: TApp) => { const s = sinceOf(a); return s ? formatTimeAgoCompact(s) : null; };
		/* AD r7 R7-AD-4: when every failing app fails the same check, the header names it once and the rows drop it */
		const bare = (t: Tile) => { const c = t.failure?.check ?? ''; return c.startsWith(t.a.app + '-') ? c.slice(t.a.app.length + 1) : c; };
		const checks = new Set(failing.map(bare));
		const sharedCheck = failing.length > 1 && checks.size === 1 ? ([...checks][0] || null) : null;
		return { sharedCheck, failing: failing.map((t) => ({ ...t, age: age(t.a) })), moving: b.moving.map((a) => ({ ...mk(a), age: age(a) })), held: b.held.map((a) => ({ ...mk(a), age: age(a) })), rest: b.rest.map(mk) };
	});
	type Bands = { sharedCheck: string | null; failing: (Tile & { age?: string | null })[]; moving: (Tile & { age?: string | null })[]; held: (Tile & { age?: string | null })[]; rest: Tile[] };
	/* GROUP BY A LABEL: remembered under `kuberik.groupBy.apps`; the filter is the URL's label.* (FleetGate `labels`, the control's chips) */
	const by = groupByState('apps');
	/* the control's menus count APPS over the unfiltered list (UX-2: the page's noun, the rows it draws); a remembered key no app carries is ignored (QA-4) */
	const drawn = $derived.by(() => { const s = liveSource(); return s ? new Set(withSource(s.unfiltered ?? s, () => homeModel(scenario).apps.map((a) => a.app))) : null; });
	const U = $derived(appLabelUniverse(listQuery.data?.rollouts?.items ?? [], drawn));
	const gKey = $derived(liveGroupKey(by.key, U));
	const urlClauses = $derived(clausesOfParams(page.url.searchParams));
	/* R3-UX-3: a clause for a key no app carries filters nothing; it stays a chip marked "not applied" */
	/* applied = the key exists on ANY rollout (the list filters over every rollout, drawn app or not), not only on the drawn apps' universe */
	const unapplied = $derived(unappliedClauses(urlClauses, appliedKeys(), new Set(), fleetReady()));
	const clauses = $derived(urlClauses.filter((c) => !unapplied.includes(c)));
	/* the Label menu counts like every page: rows kept by every clause but the menu key's own */
	const menuU = $derived(appLabelMenu(listQuery.data?.rollouts?.items ?? [], clauses, drawn, appliedKeys()));
	const go = (p: URLSearchParams) => goto(page.url.pathname + queryString(p), { replaceState: true, keepFocus: true, noScroll: true });
	/* the page's own toolbar is the navbar's empty right side (shell-chrome `pageActions`): icon-only below 640 */
	const chrome = tryShellChrome();
	$effect(() => { if (!chrome) return; chrome.pageActions = actions; return () => { if (chrome.pageActions === actions) chrome.pageActions = null; }; });
	const G = $derived(gKey ? groupApps(A.items, (a) => a.app, liveSource()?.rollouts ?? [], gKey) : []);
	/** the page's four bands narrowed to one group's apps (each band keeps its own order; the shared-check header is re-derived for the group) */
	function subOf(apps: readonly TApp[]): Bands {
		const mine = new Set(apps.map((a) => a.app));
		const keep = <T extends Tile>(ts: T[]) => ts.filter((t) => mine.has(t.a.app));
		const failing = keep(F.failing);
		const bare = (t: Tile) => { const c = t.failure?.check ?? ''; return c.startsWith(t.a.app + '-') ? c.slice(t.a.app.length + 1) : c; };
		const checks = new Set(failing.map(bare));
		return { sharedCheck: failing.length > 1 && checks.size === 1 ? ([...checks][0] || null) : null, failing, moving: keep(F.moving), held: keep(F.held), rest: keep(F.rest) };
	}
	/* ── ?opt=f3b (round 8): the same bands as F, drawn by AppsRefined. Extra facts it draws: the target's env and site, and the held cause groups ── */
	const flat = (t: Tile & { age?: string | null }): RefinedApp => ({ app: t.a.app, word: t.word, lane: t.lane, line: t.line, failure: t.failure, action: t.action, build: t.build, age: t.age ?? null });
	const targetOf = (a: TApp) => targetWords(a.placeList.find((x) => x.href === a.row?.href), placeWord(a.row?.where) ?? null);
	/** the cause as a group name: "by Business hours" -> "Business hours" (the card title already says Held) */
	const causeName = (parts: readonly CausePart[]): CausePart[] => { const [h, ...rest] = parts; return typeof h === 'string' ? [h.replace(/^by\s+/, ''), ...rest] : [...parts]; };
	const R = $derived.by((): RefinedPage => {
		const groupOf = (t: (typeof F.held)[number]) => heldGroupOf({ word: t.word.word, cause: t.line?.cause?.length ? causeText(t.line.cause) : null });
		const groups: HeldGroup[] = heldGroups(F.held, groupOf).map(({ key, items }) => {
			const t = items[0], rb = keyOfWord(t.word.word) === 'rolledBack';
			return { key, cause: rb ? [] : t.line?.cause?.length ? causeName(t.line.cause) : [t.word.word], kind: rb ? null : (t.line?.causeKind ?? null), rolledBack: rb, apps: items.map(flat) };
		});
		return { sharedCheck: F.sharedCheck, failing: F.failing.map(flat), moving: F.moving.map((t) => ({ ...flat(t), target: targetOf(t.a) })), held: groups, heldCount: F.held.length, rest: F.rest.map(flat) };
	});
</script>

{#snippet mapLink()}<a href="/dependencies" class="nav-link ap-map" data-service-map-link aria-label="Service map"><span class="sm:hidden">Map</span><span class="hidden sm:inline">Service map</span> ›</a>{/snippet}

{#snippet actions()}
	<LabelControl universe={menuU} {clauses} noun="app" groupBy={gKey} ongroup={(k) => by.set(k)} phoneWord={false}
		ontoggle={(k, v) => go(toggleLabelParam(page.url.searchParams, k, v))} />
{/snippet}

{#snippet rollMark(state: 'failing' | 'held' | 'moving' | 'waiting' | 'total')}<StatusMark state={state === 'failing' ? 'failed' : state === 'moving' ? 'deploying' : 'held'} />{/snippet}

{#snippet filmHead(title: string, tone: 'danger' | 'active' | 'held' | 'subtle', count: string, first: boolean, grouped = false)}
	{#if grouped}
		<!-- inside a group card the band is a LIGHT DIVIDER (the group's own header is the only header): mark + word, the shared check after it -->
		<div class="ap-div" data-film-head data-band-divider><MarkDot {tone} /><span>{title}</span>{#if count}<span class="ap-div-x">{count}</span>{/if}{#if first}{@render mapLink()}{/if}</div>
	{:else}
	<!-- AD r7 R7-AD-7: ONE header form on the page, the Card header's grammar on the page surface: 47 tall, the mark in the icon's 16px
	     slot, 14/600 title, the rollup right at 12px (the Failing Card's own header is the same three things in a box) -->
	<div class="ap-fhead" data-film-head>
		<MarkDot {tone} />
		<h2 class="ap-fhead-title">{title}</h2>
		<span class="ap-fhead-rollup ap-count">{count}</span>
		{#if first}{@render mapLink()}{/if}
	</div>
	{/if}
{/snippet}

{#snippet filmTile(t: Tile)}
	<AppTile kind="card" app={t.a.app} href="/apps/{encodeURIComponent(t.a.app)}" word={t.word} lane={t.lane} hrefFor={nodeHref} recovered={(n) => failureRecovered(nodeHref(n))} rolledBack={(n) => rolledBackAt(nodeHref(n))} line={t.line} mark />
{/snippet}

{#snippet restRow(t: Tile)}
	<AppTile kind="row" app={t.a.app} href="/apps/{encodeURIComponent(t.a.app)}" word={t.word} lane={t.lane} hrefFor={nodeHref} recovered={(n) => failureRecovered(nodeHref(n))} rolledBack={(n) => rolledBackAt(nodeHref(n))} build={t.build} />
{/snippet}

{#snippet failLine(t: Tile & { age?: string | null }, showCheck = true)}
	<AppLine kind="fail" {showCheck} app={t.a.app} href="/apps/{encodeURIComponent(t.a.app)}" word={t.word} failure={t.failure} action={t.action} age={t.age ?? null} lane={t.lane} hrefFor={nodeHref} recovered={(n) => failureRecovered(nodeHref(n))} rolledBack={(n) => rolledBackAt(nodeHref(n))} />
{/snippet}

{#snippet film(b: Bands, grouped: boolean, first: boolean)}
			<div class="ap-col flex min-w-0 flex-col {grouped ? 'gap-0' : 'gap-8'}">
				{#if b.failing.length}
					<section id={grouped ? undefined : 'attention'} data-section="failing" data-band="needs" data-apps-band="failing">
						{#if grouped}
							<!-- inside a group card: the band header + one-line rows, never a card in a card -->
							{@render filmHead('Failing', 'danger', b.sharedCheck ?? '', first, true)}
							<ul class="ap-lines ap-lines-fail" data-layout="list">{#each b.failing as t (t.a.app)}{@render failLine(t, !b.sharedCheck)}{/each}</ul>
						{:else}
						<!-- ONE Failing card, the apps as rows inside it; red only on the header mark and each strip's place mark -->
						<Card title="Failing" icon={MarkDot} padded={false}>
							{#snippet rollup()}<span class="ap-count" data-apps-fail-count>{b.failing.length} failing{#if b.sharedCheck}<span class="ap-count-check">{b.sharedCheck}</span>{/if}</span>{/snippet}
							<ul class="ap-lines ap-lines-fail ap-lines-boxed" data-layout="list">{#each b.failing as t (t.a.app)}{@render failLine(t, !b.sharedCheck)}{/each}</ul>
						</Card>
						{/if}
					</section>
				{:else if !grouped}
					<p class="t-meta text-fg-subtle" data-band="calm">Nothing is failing.</p>
				{/if}
				{#if b.moving.length}
					<section id={grouped ? undefined : 'in-progress'} data-section="in-progress" data-band="active" data-apps-band="moving">
						{@render filmHead('In progress', 'active', grouped ? '' : plural(b.moving.length, 'app'), first && !b.failing.length, grouped)}
						{#if grouped}
							<!-- R2-DES-8: inside a group the band is full-width one-line rows like its siblings (the at-rest row: name, strip, build), not a grid cell -->
							<ul class="ap-list" data-layout="list" data-moving-list>{#each b.moving as t (t.a.app)}{@render restRow(t)}{/each}</ul>
						{:else}
						<ul class="ap-grid ap-grid-card" data-layout="grid" data-layout-reason="cards: apps in motion, as many as fit a row">{#each b.moving as t (t.a.app)}{@render filmTile(t)}{/each}</ul>
						{/if}
					</section>
				{/if}
				{#if b.held.length}
					<section id={grouped ? undefined : 'held'} data-section="held" data-band="held" data-apps-band="held">
						{@render filmHead('Held', 'held', grouped ? '' : plural(b.held.length, 'app'), first && !b.failing.length && !b.moving.length, grouped)}
						<ul class="ap-lines ap-lines-held" data-layout="list" data-held-list>
							{#each b.held as t (t.a.app)}<AppLine kind="held" app={t.a.app} href="/apps/{encodeURIComponent(t.a.app)}" word={t.word} line={t.line} age={t.age} />{/each}
						</ul>
					</section>
				{/if}
			</div>
			{#if b.rest.length}
				<section id={grouped ? undefined : 'at-rest'} class="ap-rest min-w-0" data-section="at-rest" data-band="at-rest" data-apps-band="rest">
					{@render filmHead('At rest', 'subtle', grouped ? '' : plural(b.rest.length, 'app'), false, grouped)}
					<ul class="ap-list" data-layout="list" data-at-rest-list>{#each b.rest as t (t.a.app)}{@render restRow(t)}{/each}</ul>
				</section>
			{/if}
{/snippet}

<div class="w-full px-4 py-6 sm:px-6" style="container-type:inline-size" data-page="apps" data-truth-page="apps" data-apps-opt={refined ? opt : 'f3'}>
	<h1 class="sr-only">Apps</h1>
	{#if urlClauses.length}<div class="mb-4"><LabelChips {clauses} {unapplied} onclear={(k) => go(clearLabelParam(page.url.searchParams, k))} /></div>{/if}
	{#if clauses.length && !A.items.length}
		<LabelEmpty noun="app" clearWord={clearWordOf(urlLabelKeys(page.url.searchParams), false)} onclear={() => go(new URLSearchParams([...page.url.searchParams].filter(([k]) => !k.startsWith('label.'))))} />
	{:else if refined}
		<AppsRefined page={R} lanes={opt === 'f3c'} {nodeHref} recovered={(n) => failureRecovered(nodeHref(n))} rolledBack={(n) => rolledBackAt(nodeHref(n))} />
	{:else}
		{#if gKey}
			<!-- GROUPED BY A LABEL (label-grouping 2026-12-12). Arrangement: one LabelGroup card per value, and the page's own four bands drawn INSIDE it for
			     that group's apps (Failing, In progress, Held, At rest), because "which app needs me first" must still read top-down within a team, and a team
			     is the unit an operator owns. The alternative (bands outside, group tags inside) would repeat every team four times. Inside a card the Failing
			     Card would nest a card in a card, so a group draws Failing as a band header + one-line rows (the Held grammar). An app whose rollouts
			     disagree sits in each of its groups (appLabelValues). Reference: GroupCard fold + the page's own bands. -->
			<div class="ap-groups flex min-w-0 flex-col gap-4" data-apps-groups data-group-by={gKey}>
				{#each G as g, gi (g.value || '∅')}
					{@const sb = subOf(g.rows)}
					<LabelGroup title={g.title} rollup={groupRollup({ failing: sb.failing.length, held: sb.held.length, moving: sb.moving.length }, g.rows.length, 'app')} mark={rollMark} id="apg-{gi}">
						<div class="ap-page ap-page-film ap-in-group min-w-0" data-apps-film="f3">{@render film(sb, true, gi === 0)}</div>
					</LabelGroup>
				{/each}
			</div>
		{:else}
		<!-- f3: Failing → In progress → Held → At rest. Every word neutral; hue only on marks, env badges, app glyphs -->
		<div class="ap-page ap-page-film min-w-0" data-apps-page data-apps-film="f3">
			{@render film(F, false, true)}
		</div>
		{/if}
	{/if}
</div>


<style>
	section { scroll-margin-top: 16px; }
	/* AD r5 X1: 44px touch targets on the phone (the Service map link) */
	@media (max-width: 639.98px) { :global(.ap-map) { display: inline-flex; align-items: center; min-height: 44px; } }
	.ap-grid { list-style: none; margin: 0; padding: 0; display: grid; gap: 16px; align-items: stretch; min-width: 0; }
	/* the grid scales with the page: the track floor is the card's comfortable width, the count is what the width holds (no fixed widths) */
	/* AD r5 A5: 360px floor so a card keeps "build → place" on one line at every width */
	.ap-grid-card { grid-template-columns: repeat(auto-fill, minmax(min(100%, 360px), 1fr)); }
	/* the at-rest list: ONE column, full width, no box */
	.ap-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; }
	.ap-list > :global(li + li) { border-top: 1px solid color-mix(in oklab, var(--k-line) 55%, transparent); }
	/* r5 + AD r5 A2: the rows share ONE set of tracks (subgrid): name (as wide as the longest name) · strip · build. Every strip starts at one x,
	   24px after the longest name, and the build sits at the row's right end */
	@container (min-width: 640px) {
		.ap-list { display: grid; grid-template-columns: max-content minmax(0, 1fr) max-content; }
		.ap-list > :global(.apt-row) { grid-column: 1 / -1; grid-template-columns: subgrid; column-gap: 24px; }
		.ap-list :global(.apt-row .apt-strip .env-row) { justify-content: flex-start; }
	}
	/* inside a group card the bands keep the page's own rhythm; the card supplies the 16px inset the page's px-4 gave them (cards, which have no inset of their own, take it here) */
		.ap-in-group :is(.ap-lines, .ap-list) { padding: 0 16px 8px; }
	/* R2-DES-8: the In progress and At rest rows' glyph sits on the same x as the Failing/Held rows' glyph (past their band mark): 28px on a phone, 32px from 640 */
	.ap-in-group .ap-list { padding-left: 44px; }
	@media (min-width: 640px) { .ap-in-group .ap-list { padding-left: 48px; } }
	/* the band word is a light divider, not a header: no second 47px bar under the group's own */
	.ap-in-group .ap-col, .ap-in-group.ap-page { gap: 0; }
	.ap-div { display: flex; align-items: center; gap: 8px; min-height: 36px; padding: 4px 16px 0; border-top: 1px solid var(--k-line-subtle); font-size: 12px; line-height: 16px; font-weight: 500; color: var(--k-fg-subtle); }
	.ap-div-x { font-family: var(--font-mono); font-weight: 400; color: var(--k-fg-muted); }
	.ap-div :global(.ap-map) { margin-left: auto; }
	.ap-in-group .ap-col > section:first-child > .ap-div, .ap-in-group:not(:has(.ap-col > section)) .ap-rest > .ap-div { border-top: 0; }
	.ap-page { display: flex; flex-direction: column; gap: 32px; }
	/* round 7: one-line lists (held apps; the failing apps). ONE column; from 640 the rows share one set of tracks (subgrid) so every
	   column (name, build, cause, age) starts at one x, the at-rest list's pattern */
	.ap-lines { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; }
	.ap-lines > :global(li + li) { border-top: 1px solid color-mix(in oklab, var(--k-line) 55%, transparent); }
	.ap-lines-boxed { padding: 4px 0; }
	@container (min-width: 640px) {
		.ap-lines { display: grid; }
		.ap-lines-held { grid-template-columns: max-content max-content max-content minmax(0, 1fr); }
		.ap-lines-fail { grid-template-columns: max-content max-content max-content max-content minmax(240px, 1fr) max-content; }
		.ap-lines > :global(.apl) { grid-column: 1 / -1; grid-template-columns: subgrid; }
	}
	.ap-count { display: inline-flex; align-items: center; gap: 12px; font-size: 12px; line-height: 16px; color: var(--k-fg-subtle); font-variant-numeric: tabular-nums; }
	.ap-count-check { font-family: var(--font-mono); color: var(--k-fg-muted); }
	/* the page-surface header: the Card header's grammar without the box (16px inset so the mark sits in the icon's x, as in a Card) */
	.ap-fhead { display: flex; align-items: center; gap: 8px; min-height: 47px; padding: 0 16px; }
	.ap-fhead-title { margin: 0; font-size: 14px; line-height: 20px; font-weight: 600; color: var(--k-fg); }
	.ap-fhead-rollup { margin-left: auto; font-size: 12px; line-height: 16px; color: var(--k-fg-subtle); font-variant-numeric: tabular-nums; }
	.ap-fhead :global(.ap-map) { margin-left: 12px; }
</style>
