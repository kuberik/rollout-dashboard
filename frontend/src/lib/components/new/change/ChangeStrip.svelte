<svelte:options runes={true} />

<script module lang="ts">
	import { toneInk } from '$lib/view-models/state-tone';
	import type { StageState, StagePlace } from '../stages/stages-model';
	const QUIET = new Set<StageState>(['deployed', 'notreached', 'notaffected', 'replaced']);
	/** a site picker row's word ink: quiet states none; a recovered failure (every check OK again) says "Failed" in neutral ink, failing now in danger ink */
	export const siteWordInk = (p: Pick<StagePlace, 'state' | 'recovered'>): string | undefined =>
		QUIET.has(p.state) && p.state !== 'notreached' ? undefined : toneInk(p.state === 'failed' && p.recovered ? 'recovered' : p.state);
</script>

<script lang="ts">
	/**
	 * THE CHANGE'S ENVIRONMENT STRIP (change-strip r1, owner 2026-11-12: "using the environment progression mini boxes strip we
	 * already had. it just didn't have waves. it also had a shortcoming that on prod box we couldn't select exact site").
	 * "Where is my change right now, and what's next?" drawn by the ONE environment row every page uses (EnvRow, size L, neutral),
	 * each tier box holding its sites as marks in wave order, every site one tap from its rollout (the site picker).
	 * Truth: `stagesOf({ kind: 'change' })` (stages-model) — the same classified / notReached / countsOf the Changes list reads. The
	 * SHAPE (tiers, waves, the order of sites) comes from topology, never from state: a state change repaints a mark, nothing moves.
	 * No words in the strip: a word appearing would widen its box and push the next one (0px rule, tools/stability.mjs).
	 * Several apps: one row per app on a shared grid (EnvRow `lanes`).
	 */
	import EnvRow, { type EnvCell, type EnvLane, type EnvSite } from '$lib/components/EnvRow.svelte';
	import type { SiteState } from '$lib/components/SiteMark.svelte';
	import type { TChange, HomeState } from '../data';
	import { stagesOf } from '../stages/stages-model';
	import { betterRowsOf, type Where } from './where-model';

	/**
	 * `better` + `where` (?opt=better, round 2): the SAME EnvRow progression boxes, drawn as ONE column of rows (EnvRow `pairs={false}`): [glyph + app name, several apps]
	 * . tier boxes on shared tier columns with a fixed 40px join . the state WORD inside every pill (film round 2b: the film's "dev ● Deployed"; no separate state column, no row age: History and the banner carry ages). Role: where each app's change is
	 * and what it waits for, in the default strip's own grammar (no second pill style). A tier not reached is the same box with hollow marks. The fold
	 * ("N more apps · deployed") hides only fully deployed apps (where-model `betterRowsOf`).
	 */
	let { change: c, scenario = 'incident', better = false, where = null, class: className = '' }: { change: TChange; scenario?: HomeState; better?: boolean; where?: Where | null; class?: string } = $props();
	let expanded = $state(false);

	const SITE: Record<StageState, SiteState> = { deployed: 'done', checking: 'checking', paused: 'held', deploying: 'deploying', held: 'held', approval: 'approval', failed: 'failed', notreached: 'notreached', notaffected: 'notaffected', replaced: 'notaffected' };

	const stages = $derived(stagesOf({ kind: 'change', change: c }, scenario));
	const tiers = $derived([...new Set(stages.columns.map((col) => col.tier))]);
	const site = (p: StagePlace, wave: number | null): EnvSite => ({
		key: p.href,
		name: p.name,
		wave,
		state: p.state === 'approval' && p.yours ? 'approval-yours' : SITE[p.state],
		recovered: p.recovered,
		word: p.word,
		/* AD strip r2 N1: line 2 says the same fact in every scope (the App / Rollout lanes carry no step count): the state, then the currency; steps are one tap away on the rollout */
		detail: p.lag || undefined,
		build: p.current ?? undefined,
		wordInk: siteWordInk(p),
		aside: p.age ?? undefined,
		href: p.href
	});
	const lanes = $derived<EnvLane[]>(
		stages.lanes.map((l) => ({
			key: l.app,
			label: l.app,
			app: l.app,
			cells: tiers.map((t) => {
				const ps = stages.columns.flatMap((col, i) => (col.tier === t ? (l.cells[i]?.places ?? []).map((p) => ({ p, wave: col.multi ? col.wave : null })) : []));
				if (!ps.length) return null;
				const cell: EnvCell = { key: t, label: t, sites: ps.map((x) => site(x.p, x.wave)), hot: ps.some((x) => !QUIET.has(x.p.state)) };
				return cell;
			})
		}))
	);
	const plan = $derived(better && where ? betterRowsOf(where.all, expanded) : null);
	const byApp = $derived(new Map(where?.all.map((a) => [a.app, a]) ?? []));
	const several = $derived((where?.all.length ?? 0) > 1);
	/** the film's pill word (film-overview: "dev ● Deployed"): where-model's tier word, "Deployed" at rest, "Not reached" for a hollow tier. ALWAYS a word, so a pill never changes width when its state does. */
	const pillWordOf = (app: string, tier: string): string => {
		const p = byApp.get(app)?.pills.find((x) => x.tier === tier);
		const w = p?.word ?? (p && !p.reached ? 'Not reached' : 'Deployed');
		/* the strip's approval word is always the short one (PromotionLane's rule); the banner and the picker say "Needs your approval" */
		return /approval/i.test(w) ? 'Waiting' : w;
	};
	/** every word a pill can say (EnvCell.wordSlot reserves the widest): the slot is the same on every pill, so the tier columns stay shared across rows and nothing moves when a word changes */
	const WORD_SLOT = ['Deployed', 'Checking', 'Deploying', 'Held', 'Waiting', 'Paused', 'Failing', 'Failed', 'Stuck', 'Rolled back', 'Not reached', 'Newer build'];
	const bLanes = $derived<EnvLane[]>(
		plan
			? [
					...plan.rows.map((a) => {
						const l = lanes.find((x) => x.key === a.app);
						const cells = (l?.cells ?? []).map((cell) => (cell ? ({ ...cell, word: pillWordOf(a.app, cell.key), wordSlot: WORD_SLOT, wordInk: 'text-fg-muted' } satisfies EnvCell) : cell));
						return { key: a.app, label: a.app, app: several ? a.app : undefined, href: `/apps/${a.app}`, cells } satisfies EnvLane;
					}),
					...plan.folds.map((f) => ({ key: 'fold-' + f.key, label: f.text, cells: [], fold: { text: f.text, expanded: false, toggle: () => (expanded = true) } }) satisfies EnvLane),
					...(expanded && where && where.all.length > 3 ? [{ key: 'fold-less', label: 'Show fewer', cells: [], fold: { text: 'Show fewer', expanded: true, toggle: () => (expanded = false) } } satisfies EnvLane] : [])
				]
			: []
	);
	const label = $derived(
		lanes.map((l) => (lanes.length > 1 ? l.label + ': ' : '') + l.cells.filter(Boolean).map((cell) => cell!.label + ' ' + cell!.sites!.map((x) => x.name + ' ' + x.word).join(', ')).join('; ')).join('. ')
	);
</script>

<div class="w-full min-w-0 {className}" data-change-strip data-stages data-better-strip={plan ? '' : undefined} role="group" aria-label={label}>
	<div class="cs-strip min-w-0">
		{#if plan}
			<EnvRow lanes={bLanes} size="L" pairs={false} join={40} />
		{:else if lanes.length > 1}
			<EnvRow {lanes} size="L" />
		{:else if lanes.length === 1}
			<EnvRow cells={lanes[0].cells.filter((x): x is EnvCell => !!x)} lane={lanes[0].key} size="L" />
		{/if}
	</div>
</div>
