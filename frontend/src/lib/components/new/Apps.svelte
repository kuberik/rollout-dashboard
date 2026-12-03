<script lang="ts">
	import { oldestFirst, newestFirst } from '$lib/instant';
	/**
	 * SHIP LANE "apps" (2026-11-30, owner: "go much bolder"): every app is the film's calm card (AppCard: badge + name, the env strip with small
	 * marks, ONE state word); the lead tile, its banner, actions, commits and people moved behind the card's link (the app page). No rail.
	 * Sections follow the card's own word (Attention: Failing/Failed/Stuck/Waiting · Held · In flight: Deploying/Checking · At rest), so a
	 * section never contradicts its cards: a Held app used to sit under At rest or Attention. Each app once.
	 * APPS (r39 build, 2026-11-08; mock .work/home-r34/direction/r39/apps.html, FINAL.md "Apps", LANGUAGE.md "Exceptions": Apps' attention items are
	 * APP TILES in their attention state, not the shared Attention card). The operator's question: "which app needs attention first, what runs where".
	 * Composition (the base's, owner 2026-11-08): section header on the PAGE SURFACE (no band card) "Attention" -> the LEAD tile (a framed Facia, the
	 * failure banner inside, only when an app fails) and the attention tiles in an even grid -> "In flight" -> "At rest" (grouped by STATE only; the
	 * "By repo" grouping was retired, owner 2026-11-08). Every app appears once; the old Starred / In motion / Quiet band cards are
	 * retired (stars live in the sidebar; state is on each tile). References: SectionHeader (icon, rollup), Facia (the tile), PromotionLane `fill`.
	 * All grouping lives in apps-page.ts (unit-tested); this file composes the data.
	 */
	import SectionHeader from '$lib/components/SectionHeader.svelte';
	import { InboxOutline, ClockOutline, CheckOutline } from 'flowbite-svelte-icons';
	import { attentionRollup, attentionTier } from './apps-page';
	import { cardEnvs, cardWord } from './AppCard.svelte';
	import { maskLane as masked, nodeHref, NOISY } from './apps-lane';
	import { laneOf, approvalOf } from './Footprint.svelte';
	import { apps, tabPill, fleetCounts, failureRecovered, rolledBackAt, rolledBackSince, heldCauses, type TApp, type TRow } from './data';
	import { runwayRow, rowAction, actionHref, actionLabel } from './rollout-view';
	import AppTile, { type TileLine, type TileFailure, type TileAction } from './apps/AppTile.svelte';
	import { bandApps, keyOfWord, primaryRollbackIndex, dropWhere, holdKindIndex, orderBands, isOrderOpt, filmBands, isFilmOpt, type OrderFacts } from './apps/apps-index';
	import AppLine from './apps/AppLine.svelte';
	import MarkDot from './apps/MarkDot.svelte';
	import './env/held-amber.css';
	import Card from '$lib/components/Card.svelte';
	import { ExclamationCircleOutline } from 'flowbite-svelte-icons';
	import { causeText } from '$lib/view-models/gate-label';
	import { TIER_ORDER } from '$lib/view-models/promotion-lanes';
	import type { CardWord, CardEnv } from './AppCard.svelte';
	import { page } from '$app/state';
	import { formatTimeAgoCompact } from '$lib/utils';
	import type { Component } from 'svelte';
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

	let { state: scenario }: PageProps = $props();

	const A = $derived(apps(scenario));
	const built = $derived(new Map(A.items.map((a) => [a.app, laneOf(a, A.R.c.m as never, A.R.c.events as never)])));
	const byLast = (list: TApp[]) => [...list].sort((a, b) => (built.get(b.app)?.last ?? '').localeCompare(built.get(a.app)?.last ?? '') || a.app.localeCompare(b.app));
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
	/** each app counted ONCE by its worst state: failing, else waiting for approval, else its own group's kind */
	/* apps-12 AT2: 'approval' = a cell of the app says Waiting (its place is awaiting a person's approval); an approval queued behind a check is 'checking' */
	const waitsCell = (a: TApp) => a.placeList.some((p) => p.state === 'awaiting-approval');
	const worst = (a: TApp) => (a.glyph === 'failed' && a.group === 'needs' ? 'failed' : waitsCell(a) ? 'approval' : approvalOf(a, approvals) || a.group === 'needs' ? 'checking' : 'other');
	/* of those, the apps whose failure has recovered (their card reads Failed) */
	/** r34 truth-5: the header's approval fact is PLACES, fleetCounts().places.approval, the one number /rollouts, /environments and /envs/prod print (a place that is checking AND gated counts here and is not a second "checking") */
	const waitingPlaces = $derived(fleetCounts(scenario).places.approval);
	const rowWordOf = (a: TApp) => { const r = approvalOf(a, approvals)?.row ?? a.row; return r ? tabPill(r).word : ''; };
	const checking = $derived(needs.filter((a) => worst(a) === 'checking' && rowWordOf(a) === 'CHECKING').length);
	/** r6 P8 — the nav badge counts the places that need the VIEWER (Rollouts rows with needsYou); the band says how many of its apps those are, so the two numbers reconcile */
	const yours = $derived(new Set(A.R.rows.filter((r) => r.needsYou && attention.some((a) => a.app === r.app)).map((r) => r.app)).size);
	/** ship lane "apps": the card's ONE word decides its section, so a section never says one thing while its card says another (a Held app is never At rest) */
	const cardOf = $derived(new Map(A.items.map((a) => { const lane = laneFor(a, needs.some((n) => n.app === a.app)); const rec = (n: LaneNode) => failureRecovered(nodeHref(n)); return [a.app, { envs: cardEnvs(lane, rec, nodeHref), word: cardWord(lane, rec, (n) => rolledBackAt(nodeHref(n))) }]; })));
	const wordOf = (a: TApp) => cardOf.get(a.app)?.word.word ?? '';
	const ATTN = new Set(['Failing', 'Failed', 'Stuck', 'Waiting']), HELD = new Set(['Held', 'Paused', 'Rolled back']), MOVING = new Set(['Deploying', 'Checking']);
	const attention = $derived([...needs.filter((a) => ATTN.has(wordOf(a))), ...byLast(A.items.filter((a) => ATTN.has(wordOf(a)) && !needs.some((n) => n.app === a.app)))]);
	const held = $derived(byLast(A.items.filter((a) => HELD.has(wordOf(a)))));
	const byState = $derived({ inFlight: byLast(A.items.filter((a) => MOVING.has(wordOf(a)))), atRest: byLast(A.items.filter((a) => !ATTN.has(wordOf(a)) && !HELD.has(wordOf(a)) && !MOVING.has(wordOf(a)))) });
	const failing = $derived(attention.filter((a) => wordOf(a) === 'Failing' || wordOf(a) === 'Failed').length);
	const recoveredN = $derived(attention.filter((a) => wordOf(a) === 'Failed').length);
	const waiting = $derived(attention.filter((a) => wordOf(a) === 'Waiting').length);
	const calm = $derived(scenario !== 'incident' && !failing);
	/** every app the Attention section does not claim, split by state: In flight, then At rest (newest activity first) */
	const rollup = $derived(attentionRollup({ failing, recovered: recoveredN, approval: waiting, yours }));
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
		const rollouts = d.rollouts.items as Rollout[];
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

	/* ── apps-v2: the page by state. ?opt=1 and ?opt=2 are the two alternatives (all cards; a project grid) ── */
	const opt = $derived(page.url.searchParams.get('opt') ?? '0');
	type Tile = { a: TApp; word: CardWord; lane: Lane; envs: CardEnv[]; line: TileLine | null; failure: TileFailure | null; action: TileAction | null; build: string | null; ago: string | null };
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
	/** round 6 (owner 2026-12-03 "colouring ... or ordering"): ?opt=c1|c2|c3 pick a colour + order option (apps-index `orderBands`); no opt = today's page */
	const ord = $derived(isOrderOpt(opt) ? opt : null);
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
			const last = built.get(a.app)?.last;
			return { a, word: c.word, envs: c.envs, lane: laneFor(a, needs.some((n) => n.app === a.app)), line: lineOf(a, w), failure: keyOfWord(w) === 'failed' ? failureOf(a) : null,
				action: act?.kind === 'rollback' ? { href: actionHref(act), label: actionLabel(act), primary: false } : null, build: runsOf(a), ago: last ? formatTimeAgoCompact(last) + ' ago' : null };
	}
	const bands = $derived.by(() => {
		const order = [...attention, ...A.items.filter((a) => !attention.some((x) => x.app === a.app))];
		const b0 = bandApps(order, wordOf);
		const b = ord ? orderBands(b0, ord, factsOf) : b0;
		const failing = b.failing.map(mk);
		const p = primaryRollbackIndex(failing);
		if (p >= 0) failing[p] = { ...failing[p], action: { ...failing[p].action!, primary: true } };
		return { failing, active: b.active.map(mk), rest: b.rest.map(mk) };
	});
	/** the Failing header's rollup: the count of apps (the title and every card already say Failing), and how many are the viewer's */
	const failYours = (n: number): Rollup => [plural(bands.failing.length, 'app'), ...(n ? [`${n} yours`] : [])];
	/** the Failing header counts only what it holds (waiting apps sit in the next section, which counts them) */
	const failRollup = $derived(failYours(new Set(A.R.rows.filter((r) => r.needsYou && bands.failing.some((t) => t.a.app === r.app)).map((r) => r.app)).size));

	/* ── round 7 (Luka 2026-12-03): ?opt=f1|f2|f3. No coloured text; Failing → In progress → Held → At rest, never mixed; held apps are one-line
	   rows, not cards. The three options differ only in how several failing apps are drawn (apps-index `filmBands` holds the one order). ── */
	const film = $derived(isFilmOpt(opt) ? opt : null);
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
		return { sharedCheck, failing: failing.map((t) => ({ ...t, age: age(t.a) })), moving: b.moving.map(mk), held: b.held.map((a) => ({ ...mk(a), age: age(a) })), rest: b.rest.map(mk) };
	});
</script>

{#snippet mapLink()}<a href="/dependencies" class="nav-link ap-map" data-service-map-link aria-label="Service map"><span class="sm:hidden">Map</span><span class="hidden sm:inline">Service map</span> ›</a>{/snippet}

{#snippet tile(t: Tile, kind: 'lead' | 'card' | 'row' | 'tile' | 'preview', wide = false, hero = false)}
	<AppTile {kind} app={t.a.app} href="/apps/{encodeURIComponent(t.a.app)}" word={t.word} lane={t.lane} hrefFor={nodeHref} recovered={(n) => failureRecovered(nodeHref(n))} rolledBack={(n) => rolledBackAt(nodeHref(n))} line={t.line} failure={t.failure} action={t.action} build={t.build} ago={t.ago} {wide} {hero} tone={ord ?? 'base'} />
{/snippet}

{#snippet filmHead(title: string, tone: 'danger' | 'active' | 'held' | 'subtle', count: string, first: boolean, check: string | null = null)}
	<!-- AD r7 R7-AD-7: ONE header form on the page, the Card header's grammar on the page surface: 47 tall, the mark in the icon's 16px
	     slot, 14/600 title, the rollup right at 12px (the f3 Failing Card's own header is the same three things in a box) -->
	<div class="ap-fhead" data-film-head>
		<MarkDot {tone} />
		<h2 class="ap-fhead-title">{title}</h2>
		<span class="ap-fhead-rollup ap-count">{count}{#if check}<span class="ap-count-check">{check}</span>{/if}</span>
		{#if first}{@render mapLink()}{/if}
	</div>
{/snippet}

{#snippet filmTile(t: Tile, kind: 'lead' | 'card', hero = false)}
	<AppTile {kind} app={t.a.app} href="/apps/{encodeURIComponent(t.a.app)}" word={t.word} lane={t.lane} hrefFor={nodeHref} recovered={(n) => failureRecovered(nodeHref(n))} rolledBack={(n) => rolledBackAt(nodeHref(n))} line={t.line} failure={t.failure} action={t.action} build={t.build} ago={t.ago} {hero} tone="f" mark={kind === 'card'} showWord={t.word.word !== 'Failing'} />
{/snippet}

{#snippet failLine(t: Tile & { age?: string | null }, showCheck = true)}
	<AppLine kind="fail" {showCheck} app={t.a.app} href="/apps/{encodeURIComponent(t.a.app)}" word={t.word} failure={t.failure} action={t.action} age={t.age ?? null} lane={t.lane} hrefFor={nodeHref} recovered={(n) => failureRecovered(nodeHref(n))} rolledBack={(n) => rolledBackAt(nodeHref(n))} />
{/snippet}

{#snippet head(title: string, icon: Component, rollup: Rollup, first: boolean)}
	<SectionHeader {title} {icon} {rollup}>{#snippet action()}{#if first}{@render mapLink()}{/if}{/snippet}</SectionHeader>
{/snippet}

<div class="w-full px-4 py-6 sm:px-6" style="container-type:inline-size" data-page="apps" data-truth-page="apps" data-apps-opt={opt}>
	<h1 class="sr-only">Apps</h1>
	{#if opt === '2'}
		<!-- opt2: a project grid. Every app is a project card with its strip drawn on a quiet canvas; the grid is ordered by state, a failing app spans two tracks -->
		<div class="flex min-w-0 flex-col gap-6" data-apps-page>
			{@render head('Apps', InboxOutline, rollup.length ? rollup : [plural(A.items.length, 'app')], true)}
			<ul class="ap-grid ap-grid-preview" data-layout="grid" data-layout-reason="project cards: one card per app, as many tracks as the width holds" data-band="all">
				{#each [...bands.failing, ...bands.active, ...bands.rest] as t (t.a.app)}{@render tile(t, 'preview', bands.failing.includes(t))}{/each}
			</ul>
		</div>
	{:else if film}
		<!-- round 7 (?opt=f1|f2|f3): Failing → In progress → Held → At rest. Every word neutral; hue only on marks, env badges, app glyphs -->
		<div class="ap-page ap-page-film min-w-0" data-apps-page data-apps-film={film} data-held-amber>
			<div class="ap-col flex min-w-0 flex-col gap-8">
				{#if F.failing.length}
					<section id="attention" data-section="failing" data-band="needs" data-apps-band="failing">
						{#if film === 'f3'}
							<!-- f3: ONE Failing card, the apps as rows inside it; red only on the header mark and each strip's place mark -->
							<Card title="Failing" icon={MarkDot} padded={false}>
								{#snippet rollup()}<span class="ap-count" data-apps-fail-count>{F.failing.length} failing{#if F.sharedCheck}<span class="ap-count-check">{F.sharedCheck}</span>{/if}</span>{/snippet}
								<ul class="ap-lines ap-lines-fail ap-lines-boxed" data-layout="list">{#each F.failing as t (t.a.app)}{@render failLine(t, !F.sharedCheck)}{/each}</ul>
							</Card>
						{:else}
							{@render filmHead('Failing', 'danger', `${F.failing.length} failing`, true, film === 'f1' ? F.sharedCheck : null)}
							{#if film === 'f1'}
								<!-- f1: equal neutral cards; the only red is each strip's place mark -->
								<ul class="ap-grid ap-grid-lead" data-layout="grid" data-layout-reason="failing apps as equal cards, as many as fit a row">{#each F.failing as t (t.a.app)}{@render filmTile(F.sharedCheck && t.failure ? { ...t, failure: { ...t.failure, check: null } } : t, 'lead')}{/each}</ul>
							{:else}
								<!-- f2: the most urgent app leads as one card; the other failing apps are one-line rows under it -->
								<ul class="ap-hero" data-apps-hero>{@render filmTile(F.failing[0], 'lead', true)}</ul>
								{#if F.failing.length > 1}<ul class="ap-lines ap-lines-fail ap-after-hero" data-layout="list">{#each F.failing.slice(1) as t (t.a.app)}{@render failLine(t, !F.sharedCheck)}{/each}</ul>{/if}
							{/if}
						{/if}
					</section>
				{:else}
					<p class="t-meta text-fg-subtle" data-band="calm">Nothing is failing.</p>
				{/if}
				{#if F.moving.length}
					<section id="in-progress" data-section="in-progress" data-band="active" data-apps-band="moving">
						{@render filmHead('In progress', 'active', plural(F.moving.length, 'app'), !F.failing.length)}
						<ul class="ap-grid ap-grid-card" data-layout="grid" data-layout-reason="cards: apps in motion, as many as fit a row">{#each F.moving as t (t.a.app)}{@render filmTile(t, 'card')}{/each}</ul>
					</section>
				{/if}
				{#if F.held.length}
					<section id="held" data-section="held" data-band="held" data-apps-band="held">
						{@render filmHead('Held', 'held', plural(F.held.length, 'app'), !F.failing.length && !F.moving.length)}
						<ul class="ap-lines ap-lines-held" data-layout="list" data-held-list>
							{#each F.held as t (t.a.app)}<AppLine kind="held" app={t.a.app} href="/apps/{encodeURIComponent(t.a.app)}" word={t.word} line={t.line} age={t.age} />{/each}
						</ul>
					</section>
				{/if}
			</div>
			{#if F.rest.length}
				<section id="at-rest" class="ap-rest min-w-0" data-section="at-rest" data-band="at-rest" data-apps-band="rest">
					{@render filmHead('At rest', 'subtle', plural(F.rest.length, 'app'), false)}
					<ul class="ap-list" data-layout="list" data-at-rest-list>{#each F.rest as t (t.a.app)}{@render tile(t, 'row')}{/each}</ul>
				</section>
			{/if}
		</div>
	{:else}
		<div class="ap-page min-w-0" data-apps-page>
			<div class="ap-col flex min-w-0 flex-col gap-8">
				{#if bands.failing.length}
					<section id="attention" data-section="attention" data-band="needs" data-apps-band="failing">
						{@render head('Failing', InboxOutline, failRollup, true)}
						<!-- AD r5 A1: the most urgent failing app is the page's lead object, a full-width band; the other failing apps share the row under it -->
						<ul class="ap-hero" data-apps-hero>{@render tile(bands.failing[0], 'lead', false, true)}</ul>
						{#if bands.failing.length > 1}<ul class="ap-grid ap-grid-lead" data-layout="grid" data-layout-reason="lead cards: the other failing apps, as many as fit a row">{#each bands.failing.slice(1) as t (t.a.app)}{@render tile(t, 'lead')}{/each}</ul>{/if}
					</section>
				{:else}
					<p class="t-meta text-fg-subtle" data-band="calm">Nothing is failing.</p>
				{/if}
				{#if bands.active.length}
					<section id="in-flight" data-section="in-flight" data-band="active" data-apps-band="active">
						{@render head('Held and in flight', ClockOutline, [...attentionRollup({ failing: 0, approval: waiting, yours: 0 }), plural(bands.active.length, 'app')], !bands.failing.length)}
						<ul class="ap-grid ap-grid-card" data-layout="grid" data-layout-reason="cards: held and moving apps, as many as fit a row">{#each bands.active as t (t.a.app)}{@render tile(t, opt === '1' ? 'lead' : 'card')}{/each}</ul>
					</section>
				{/if}
			</div>
			{#if bands.rest.length}
				<section id="at-rest" class="ap-rest min-w-0" data-section="at-rest" data-band="at-rest" data-apps-band="rest">
					{@render head('At rest', CheckOutline, [plural(bands.rest.length, 'app')], !bands.failing.length && !bands.active.length)}
					{#if opt === '1'}
						<ul class="ap-grid ap-grid-tile" data-layout="grid" data-layout-reason="compact tiles: calm apps, a denser grid">{#each bands.rest as t (t.a.app)}{@render tile(t, 'tile')}{/each}</ul>
					{:else}
						<ul class="ap-list" data-layout="list" data-at-rest-list>{#each bands.rest as t (t.a.app)}{@render tile(t, 'row')}{/each}</ul>
					{/if}
				</section>
			{/if}
		</div>
	{/if}
</div>


<style>
	section { scroll-margin-top: 16px; }
	/* AD r5 X1: 44px touch targets on the phone (the Service map link) */
	@media (max-width: 639.98px) { :global(.ap-map) { display: inline-flex; align-items: center; min-height: 44px; } }
	.ap-grid { list-style: none; margin: 0; padding: 0; display: grid; gap: 16px; align-items: stretch; min-width: 0; }
	/* the grids scale with the page: the track floor is the card's comfortable width, the count is what the width holds (no fixed widths) */
	/* AD r5 A1: the lead object is a full-width first row; the other failing apps share the row under it (auto-fit: no empty tracks, so two
	   failures are 2-up at any width and never wrap a name) */
	.ap-grid-lead { grid-template-columns: repeat(auto-fit, minmax(min(100%, 360px), 1fr)); }
	.ap-hero { list-style: none; margin: 0; padding: 0; }
	.ap-hero + .ap-grid-lead { margin-top: 16px; }
	/* AD r5 A5: 360px floor so a held card keeps "build → place · cause" on one line at every width */
	.ap-grid-card { grid-template-columns: repeat(auto-fill, minmax(min(100%, 360px), 1fr)); }
	/* opt1: failing and held cards are the large objects, the calm apps a dense grid of tiles */
	/* AD r5 A4: the calm apps are ONE list in opt1 too (never split into columns); the tiles keep their box */
	.ap-grid-tile { grid-template-columns: minmax(0, 1fr); gap: 8px; }
	.ap-grid-preview { grid-template-columns: repeat(auto-fill, minmax(min(100%, 340px), 1fr)); gap: 20px; }
	.ap-grid-preview { grid-auto-flow: row dense; }
	@container (min-width: 760px) { .ap-grid-preview > :global(.apt-wide) { grid-column: span 2; } }
	/* the at-rest list: ONE column, full width, no box */
	.ap-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; }
	.ap-list > :global(li + li) { border-top: 1px solid color-mix(in oklab, var(--k-line) 55%, transparent); }
	/* r5 + AD r5 A2: the rows share ONE set of tracks (subgrid): name (as wide as the longest name) · strip · build. Every strip starts at one x,
	   24px after the longest name, and the build sits at the row's right end, so the free width lies between the strip and its build inside
	   one row (a table's reading line), never as a dead right edge */
	@container (min-width: 640px) {
		.ap-list { display: grid; grid-template-columns: max-content minmax(0, 1fr) max-content; }
		.ap-list > :global(.apt-row) { grid-column: 1 / -1; grid-template-columns: subgrid; column-gap: 24px; }
		.ap-list :global(.apt-row .apt-strip .env-row) { justify-content: flex-start; }
	}
	.ap-page { display: flex; flex-direction: column; gap: 32px; }
	/* round 7: one-line lists (held apps; f2/f3 failing apps). ONE column; from 640 the rows share one set of tracks (subgrid) so every
	   column (name, build, cause, age) starts at one x, the at-rest list's pattern */
	.ap-lines { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; }
	.ap-lines > :global(li + li) { border-top: 1px solid color-mix(in oklab, var(--k-line) 55%, transparent); }
	.ap-after-hero { margin-top: 8px; }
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
	/* AD r7 R7-AD-8: the options keep ONE column of sections at every width (no right-hand At rest column); card grids add tracks instead */
	@container (min-width: 2200px) { .ap-page.ap-page-film { display: flex; flex-direction: column; align-items: stretch; } }
	/* very wide pages: the two SECTIONS sit side by side as equal fluid columns (the list itself stays one column) */
	@container (min-width: 2200px) {
		/* AD r5 A2/A5: the at-rest list gets the share its rows need (a third); the cards get the rest, so a 3-up row never wraps a name */
		.ap-page { display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 1fr); column-gap: 48px; align-items: start; }
	}
</style>

