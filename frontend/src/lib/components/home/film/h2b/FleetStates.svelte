<svelte:options runes={true} />

<script lang="ts">
	/**
	 * FLEET, TAKE H2B: THE FLEET BY STATE (exp/home-h2). Question: "how is everything else, in one look?". Four counts, every app once on
	 * its worst state (failing · held · moving · healthy), each a mark, a 20/600 figure and one word, each opening /rollouts filtered to it;
	 * under them ONE bar of the same split (settled spends no hue). Then at most three rows that need a look (name, badge, mark: the
	 * count above already says the state, AD r1) and "View all", held to the card's foot so the two columns end level.
	 * Reference: Vercel's usage summary (figures over one bar), Linear's cycle scope bar. Model: fleet-summary.ts `fleetStates`.
	 * LABELS (label-grouping r2): the card owns its Group and Label controls (in its header, icon-only on a phone) and they scope THIS CARD only:
	 * Needs you and Your changes stay app-wide. Label = the URL `label.*` params (chips under the header while active); Group = a remembered
	 * key (`kuberik.groupBy.home`) that breaks the counts into one line per value: value, its adverse states in words (marks only when non-zero),
	 * "N apps" (labels.ts groupRollup, the same words as every other page's group header).
	 */
	import { GridOutline } from 'flowbite-svelte-icons';
	import Card from '$lib/components/Card.svelte';
	import StatusMark from '$lib/components/StatusMark.svelte';
	import { environmentsPipeline } from '$lib/components/new/env/pipeline';
	import { SEG_COLOR } from '$lib/components/new/env/stage-model';
	import FilmMark from '../FilmMark.svelte';
	import { statesOfLooks, lookRows, looksByApp } from './fleet-summary';
	import { liveSource } from '$lib/components/home/sketch/fleet-source.svelte';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { groupApps, lookCountsByGroup, appLabelUniverse, appLabelMenu, knownValues, appsMatching, liveGroupKey, clausesOfParams, toggleLabelParam, clearLabelParam, rolloutsHref } from '$lib/components/new/label-page';
	import { groupByState } from '$lib/components/new/group-by.svelte';
	import { queryString } from '$lib/components/filter/filter-model';
	import LabelControl from '$lib/components/labels/LabelControl.svelte';
	import GroupRollup from '$lib/components/labels/GroupRollup.svelte';
	import LabelEmpty from '$lib/components/labels/LabelEmpty.svelte';
	import LabelChips from '$lib/components/new/LabelChips.svelte';
	import { appliedKeys, fleetReady } from '$lib/labels/fleet-labels.svelte';
	import { clearWord as clearWordOf, urlLabelKeys, countWord, groupRollup, unappliedClauses, rollupText, type RollupState, type RollupPart } from '$lib/labels/labels';
	import FleetLookRows from './FleetLookRows.svelte';
	import type { HomeState } from '$lib/components/new/data';
	import type { HomeFilm } from '../home-film';
	let { hs, F, bar = true }: { hs: HomeState; F: HomeFilm; /** h3c (film audit 2026-12-04): false = no 4-colour segmented bar (a foreign shape repeating the counts above it) and no mark on Healthy (healthy spends no hue), so the four groups hold one line at 1440 on 200 apps; `/` keeps both until Luka OKs */ bar?: boolean } = $props();
	/* every app once on its worst state, then only the apps this card's own label scope keeps (no scope = all) */
	const rollouts = $derived(liveSource()?.rollouts ?? []);
	const looksAll = $derived(looksByApp(environmentsPipeline(hs)));
	const urlClauses = $derived(clausesOfParams(page.url.searchParams));
	const U = $derived(appLabelUniverse(rollouts, new Set(looksAll.keys())));
	/* R3-UX-3: a clause for a key no app carries filters nothing; it stays a chip marked "not applied" */
	const unapplied = $derived(unappliedClauses(urlClauses, appliedKeys(), new Set(), fleetReady()));
	const clauses = $derived(urlClauses.filter((c) => !unapplied.includes(c)));
	/* the Label menu counts like every page: rows kept by every clause but the menu key's own */
	const menuU = $derived(appLabelMenu(rollouts, clauses, new Set(looksAll.keys()), appliedKeys()));
	const scope = $derived(clauses.length ? appsMatching(rollouts, clauses, appliedKeys()) : null);
	const looks = $derived(scope ? new Map([...looksAll].filter(([a]) => scope.has(a))) : looksAll);
	const S = $derived(statesOfLooks(looks));
	const by = groupByState('home');
	/* a remembered key no app carries is ignored (QA-4): the card is not grouped and the control still offers None */
	const groupBy = $derived(liveGroupKey(by.key, U));
	const go = (p: URLSearchParams) => goto(page.url.pathname + queryString(p), { replaceState: true, keepFocus: true, noScroll: true });
	const to = (state?: string) => rolloutsHref(page.url.searchParams, undefined, state);
	/* GROUPED: the scoped apps counted per label value (an app whose rollouts disagree counts in each of its groups) */
	const GROUPS = $derived.by(() => {
		if (!groupBy) return [];
		const gs = groupApps([...looks.keys()], (a) => a, rollouts, groupBy);
		/* R2-UX-8: "No team" drills in as `label.team!=<every known value>` (rollouts that carry none of them) */
		const none = knownValues(rollouts, groupBy); /* R3-QA-5: from every rollout, not only the apps drawn */
		const counts = lookCountsByGroup(looks, gs.map((g) => ({ apps: g.rows })));
		return gs.map((g, i) => {
			const c = counts[i]!;
			const parts = groupRollup({ failing: c.failing, held: c.held, moving: c.moving }, c.total, 'app');
			return { ...g, c, parts, href: g.value ? rolloutsHref(page.url.searchParams, { key: groupBy, value: g.value }) : none ? rolloutsHref(page.url.searchParams, { key: groupBy, value: '', not: none }) : null };
		});
	});
	const mark: Record<RollupState, 'failed' | 'held' | 'deploying'> = { failing: 'failed', held: 'held', moving: 'deploying', waiting: 'held' };
	/* the look rows and "+N more" belong to the scope too; a grouped card lists no rows (the group lines already say which team is adverse) */
	const trouble = $derived(scope ? F.fleet.trouble.filter((t) => scope.has(t.app)) : F.fleet.trouble);
	/* R4-UX-6: ONE group that is the filter itself ("payments" under team:payments) adds nothing: the card reads as the scoped summary, not the same word and count twice */
	const grouped = $derived(!!groupBy && !(GROUPS.length === 1 && clauses.some((c) => c.key === groupBy && c.op === 'is')));
	const look = $derived(grouped ? [] : lookRows(trouble));
	/* "4 Failing" over three rows: the rest is one tap away (stress 18 -> "+15 more") */
	const moreFailing = $derived(grouped ? 0 : Math.max(0, S.failing - look.filter((t) => t.mark === 'failed').length));
	/* R3-DES-1: the card header already says "N apps"; the scoped row spends its words on states (the total returns only when no state is non-zero, so the row is never empty) */
	const scopedAll = $derived(groupRollup({ failing: S.failing, held: S.held, moving: S.moving }, S.total, 'app'));
	/* R4-QA-4: with nothing adverse the row says ONE word instead of repeating the header's "N apps" */
	const scopedParts = $derived<RollupPart[]>(scopedAll.length > 1 ? scopedAll.filter((p) => p.state !== 'total') : [{ state: 'total', n: S.total, text: 'All healthy' }]);
	const cells = $derived([
		{ k: 'failing', n: S.failing, word: 'Failing', href: to('failing'), color: SEG_COLOR.failing },
		{ k: 'held', n: S.held, word: 'Held', href: to('held'), color: SEG_COLOR.held },
		{ k: 'moving', n: S.moving, word: 'Moving', href: to('in-flight'), color: SEG_COLOR.moving },
		{ k: 'healthy', n: S.healthy, word: 'Healthy', href: to('at-rest'), color: SEG_COLOR.healthy }
	]);
</script>

{#snippet gmark(state: RollupPart['state'])}{#if state !== 'total'}<StatusMark state={mark[state]} />{/if}{/snippet}

<Card icon={GridOutline} title="Rollouts" titleHref={to()} padded={false} class="h-full" bodyClass="flex flex-col">
	{#snippet rollup()}
		<!-- the card's own Group + Label (raised above the header's stretched link); icon-only on a phone -->
		<span class="fq-c relative z-10"><LabelControl universe={menuU} {clauses} noun="app" {groupBy} ongroup={(k) => by.set(k)} phoneWord={false}
			ontoggle={(k, v) => go(toggleLabelParam(page.url.searchParams, k, v))} /></span>
		<span class="t-meta tabular-nums text-fg-subtle" data-fleet-rollup>{countWord(S.total, 'app')}</span>
	{/snippet}
	{#if urlClauses.length}<div class="px-4 pt-3" data-fleet-scope><LabelChips {clauses} {unapplied} onclear={(k) => go(clearLabelParam(page.url.searchParams, k))} /></div>{/if}
	{#if clauses.length && !S.total}
		<div><LabelEmpty inset noun="app" clearWord={clearWordOf(urlLabelKeys(page.url.searchParams), false)} onclear={() => go(new URLSearchParams([...page.url.searchParams].filter(([k]) => !k.startsWith('label.'))))} /></div>
	{:else if grouped}
		<!-- GROUPED (label-grouping r2, R2-DECISIONS section 1): one line per label value, in the one header grammar: value, then the adverse states in words
		     (a mark only on a non-zero state, text neutral), then "N apps". Reference: the FleetLookRows row (44px link, hairline between). -->
		<ul class="fg m-0 list-none p-0" data-fleet-groups data-group-by={groupBy} data-layout="list">
			{#each GROUPS as g (g.value || '∅')}
				<li><svelte:element this={g.href ? 'a' : 'div'} class="fg-r" href={g.href ?? undefined} data-fleet-group={g.title} aria-label="{g.title}, {rollupText(g.parts)}">
					<span class="fg-v" title={g.title}>{g.title}</span>
					<span class="fg-c t-meta text-fg-subtle tabular-nums" data-fg-rollup><GroupRollup parts={g.parts} mark={gmark} /></span>
				</svelte:element></li>
			{/each}
		</ul>
	{:else if clauses.length}
		<!-- SCOPED (R2-DES-5, R3 section 2): the four counts shrink to the one rollup grammar, non-zero states only, so a filter never reads "0 Failing 1 Held 0 Moving". One link to the scoped Rollouts. -->
		<a class="fs-r" href={to()} data-fleet-states data-fleet-scoped aria-label="Scoped rollouts, {rollupText(scopedParts)}"><span class="t-meta tabular-nums text-fg-subtle"><GroupRollup parts={scopedParts} mark={gmark} /></span></a>
	{:else}
	<div class="fx" class:fx--bare={!bar} data-fleet-states>
		<!-- data-layout="canvas": four counts of one summary side by side (a stat row), not one list split into columns -->
		<ul class="fx-cells m-0 list-none p-0" data-layout="canvas">
			{#each cells as c (c.k)}
				<li><a class="fx-c" href={c.href} data-fleet-count={c.k} class:fx-zero={!c.n}>
					<span class="fx-top">{#if c.k === 'failing'}<StatusMark state="failed" />{:else if c.k === 'held'}<StatusMark state="held" />{:else if c.k === 'moving'}<StatusMark state="deploying" />{:else if bar}<FilmMark mark="done" />{/if}<span class="fx-n tabular-nums">{c.n}</span></span>
					<span class="fx-w">{c.word}</span>
				</a></li>
			{/each}
		</ul>
		{#if bar && S.total}
			<span class="fx-bar" role="img" aria-label={cells.map((c) => `${c.n} ${c.word.toLowerCase()}`).join(', ')}>
				{#each cells.filter((c) => c.n) as c (c.k)}<span style:flex-grow={c.n} style:background={c.color}></span>{/each}
			</span>
		{/if}
	</div>
	{/if}
	<FleetLookRows rows={look} builds={F.fleetBuilds} all="View all on Rollouts ›" words={false} more={moreFailing} allHref={to()} moreHref={to('failing')} />
</Card>

<style>
	/* the 32px menu buttons must not grow the 47px header: the wrapper gives back the card header's own padding */
	.fq-c { margin: -8px 0; }
	/* R4-DES-4: on a phone the Group/Label buttons are 32px like the desktop ones (the 47px header stays 47px); the 44px hit target is an ::after, as LabelChip does it */
	@media (max-width: 639.98px) {
		.fq-c :global(.tm-b) { height: 32px; position: relative; }
		.fq-c :global(.tm-b)::after { content: ''; position: absolute; inset: -6px -2px; }
	}
	.fx { display: flex; flex-direction: column; gap: 16px; padding: 16px 16px 20px; }
	/* h3c (no bar): the count band is one 48 row, the film's row rhythm (AD h3c r4: 72 tall once the bar was cut) */
	.fx--bare { padding: 6px 16px; }
	/* groups sized to their content (a count and its word never part), whole groups wrap when they cannot fit; never stretched to quarters */
	.fx-cells { display: flex; flex-wrap: wrap; gap: 0 12px; }
	/* a phone card (~326 wide) cannot hold the four groups on one line (demo 347, stress 383): a designed 2x2 at two fixed x instead of a
	   ragged wrap ("12 Healthy" alone on line 2) */
	@media (max-width: 639.98px) {
		.fx-cells { display: grid; grid-template-columns: repeat(2, max-content); gap: 0 24px; }
	}
	.fx-c { display: flex; flex-direction: row; align-items: center; flex-wrap: nowrap; white-space: nowrap; gap: 8px; min-height: 44px; padding: 8px; margin: -4px -8px; border-radius: 8px; }
	.fx-c:hover { background: var(--k-hover); }
	.fx-c:focus-visible { outline: 2px solid var(--focus-ring-color); outline-offset: 2px; }
	.fx-top { display: inline-flex; align-items: center; gap: 8px; }
	/* Luka 2026-12-04: no large text except the 24/600 page title; the count is 14/600 beside its mark, the word 13 muted on the same line */
	.fx-n { font-size: 14px; font-weight: 600; line-height: 20px; color: var(--k-fg); }
	.fx-w { font-size: 13px; line-height: 20px; color: var(--k-fg-muted); }
	.fx-zero .fx-n, .fx-zero .fx-w { color: var(--k-fg-subtle); }
	.fs-r { display: flex; align-items: center; min-height: 44px; padding: 6px 16px; color: var(--k-fg); }
	a.fs-r:hover { background: var(--k-hover); }
	a.fs-r:focus-visible { outline: 2px solid var(--focus-ring-color); outline-offset: -2px; }
	.fx-bar { display: flex; gap: 2px; height: 6px; border-radius: 3px; overflow: hidden; }
	.fx-bar > span { min-width: 3px; }
	/* grouped: value left, its rollup words right on one line; a narrow card (container < 400) drops the rollup under the value */
	.fg { container-type: inline-size; }
	.fg > li + li { border-top: 1px solid var(--k-line-subtle); }
	.fg-r { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 0 16px; min-height: 44px; padding: 6px 16px; color: var(--k-fg); }
	a.fg-r:hover { background: var(--k-hover); }
	a.fg-r:focus-visible { outline: 2px solid var(--focus-ring-color); outline-offset: -2px; }
	.fg-v { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 14px; line-height: 20px; font-weight: 600; }
	.fg-c { display: inline-flex; flex-wrap: wrap; justify-content: flex-end; align-items: center; gap: 0 6px; }
	@container (max-width: 399px) {
		.fg-r { grid-template-columns: minmax(0, 1fr); gap: 0; padding-top: 8px; padding-bottom: 8px; }
		.fg-c { justify-content: flex-start; }
	}
</style>
