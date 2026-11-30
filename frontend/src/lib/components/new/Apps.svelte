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
	import { InboxOutline, ClockOutline, CheckOutline, PauseOutline } from 'flowbite-svelte-icons';
	import { attentionRollup, attentionTier } from './apps-page';
	import AppCard, { cardEnvs, cardWord } from './AppCard.svelte';
	import { maskLane as masked, nodeHref, NOISY } from './apps-lane';
	import { laneOf, approvalOf } from './Footprint.svelte';
	import { apps, tabPill, fleetCounts, failureRecovered, rolledBackAt, type TApp, type TRow } from './data';
	import { runwayRow, rowAction } from './rollout-view';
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
	/** the page's own width (the sidebar eats 232px from 640 up, so viewport breakpoints lie) */
	let W = $state(0);
	/** ONE column rule for every grid on the page: the film's calm cards (~360px and up) as many as fit, a short last row stays short */
	const cols = $derived(W < 640 ? 1 : W < 1000 ? 2 : W < 1500 ? 3 : W < 2100 ? 4 : W < 2700 ? 5 : 6);
	const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
</script>

{#snippet mapLink()}<a href="/dependencies" class="nav-link" data-service-map-link aria-label="Service map"><span class="sm:hidden">Map</span><span class="hidden sm:inline">Service map</span> ›</a>{/snippet}

{#snippet tile(a: TApp)}
	{@const c = cardOf.get(a.app)}
	{#if c}<AppCard app={a.app} href="/apps/{encodeURIComponent(a.app)}" envs={c.envs} word={c.word} />{/if}
{/snippet}

<div class="w-full px-4 py-6 sm:px-6" style="container-type:inline-size" bind:clientWidth={W} data-page="apps" data-truth-page="apps">
	<h1 class="sr-only">Apps</h1>
			<!-- data-layout="grid" (below): a grid of independent app tiles, each its own object; it gains columns with the viewport, it is not one list split in two -->
	<div class="flex min-w-0 flex-col gap-8" data-apps-page>
		{#if attention.length}
			<section id="attention" data-section="attention" data-band="needs">
				<SectionHeader title="Attention" icon={InboxOutline} {rollup}>{#snippet action()}{@render mapLink()}{/snippet}</SectionHeader>
				<ul class="ap-grid" data-layout="grid" style="--cols:{cols}">{#each attention as a (a.app)}{@render tile(a)}{/each}</ul>
			</section>
		{:else}
			<p class="t-meta text-fg-subtle" data-band="calm">Nothing needs attention.</p>
		{/if}

		{#if held.length}
			<section id="held" data-section="held" data-band="held">
				<SectionHeader title="Held" icon={PauseOutline} rollup={[plural(held.length, 'app')]}>{#snippet action()}{#if !attention.length}{@render mapLink()}{/if}{/snippet}</SectionHeader>
				<ul class="ap-grid" data-layout="grid" style="--cols:{cols}">{#each held as a (a.app)}{@render tile(a)}{/each}</ul>
			</section>
		{/if}

		{#if byState.inFlight.length}
			<section id="in-flight" data-section="in-flight" data-band="in-flight">
				<SectionHeader title="In flight" icon={ClockOutline} rollup={[plural(byState.inFlight.length, 'app')]}>{#snippet action()}{#if !attention.length && !held.length}{@render mapLink()}{/if}{/snippet}</SectionHeader>
				<ul class="ap-grid" data-layout="grid" style="--cols:{cols}">{#each byState.inFlight as a (a.app)}{@render tile(a)}{/each}</ul>
			</section>
		{/if}

		{#if byState.atRest.length}
			<section id="at-rest" data-section="at-rest" data-band="at-rest">
				<SectionHeader title="At rest" icon={CheckOutline} rollup={[plural(byState.atRest.length, 'app')]}>{#snippet action()}{#if !attention.length && !held.length && !byState.inFlight.length}{@render mapLink()}{/if}{/snippet}</SectionHeader>
				<ul class="ap-grid" data-layout="grid" style="--cols:{cols}">{#each byState.atRest as a (a.app)}{@render tile(a)}{/each}</ul>
			</section>
		{/if}
	</div>
</div>

<style>
	section { scroll-margin-top: 16px; }
	/* the film's calm cards, 16px apart (the page's card gap) */
	.ap-grid { list-style: none; margin: 0; padding: 0; display: grid; gap: 16px; grid-template-columns: repeat(var(--cols, 2), minmax(0, 1fr)); grid-auto-rows: auto; align-items: stretch; min-width: 0; }
</style>
