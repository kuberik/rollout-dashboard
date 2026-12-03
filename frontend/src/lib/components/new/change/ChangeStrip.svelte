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
	import { stateKeyOf, worstKey, STATE_WORD } from '$lib/view-models/app-state-word';
	import { failedWord } from '../state-words';
	import { hueInk } from '$lib/view-models/state-tone';
	import { summaryInk } from './detail-model';

	let { change: c, scenario = 'incident', film = false, class: className = '' }: { change: TChange; scenario?: HomeState; /** changes-r6 `?opt=film` (needs Luka's OK): the hero film's strip — each box says its state word (the App overview's strip), the places count sits at the row's right edge */ film?: boolean; class?: string } = $props();

	/* film: every word a box can say, drawn invisibly under the real one so a state change never resizes a box (EnvRow wordSlot) */
	const SLOT = ['Deployed', 'Checking', 'Deploying', 'Waiting', 'Held', 'Paused', 'Failing', 'Failed', 'Not reached', 'Not affected'];
	/** film: a tier box's ONE word — the worst place's state word (app-state-word.ts), "Deployed" when every reached place runs it, else the places' own word */
	const tierWord = (ps: StagePlace[]): { word: string; ink?: string } | null => {
		const live = ps.filter((p) => p.state !== 'notreached' && p.state !== 'notaffected' && p.state !== 'replaced');
		if (!live.length) return ps.length ? { word: ps.every((p) => p.state === 'notaffected' || p.state === 'replaced') ? 'Not affected' : 'Not reached', ink: 'text-fg-subtle' } : null;
		const key = worstKey(live.map((p) => stateKeyOf(p.state === 'approval' ? 'awaiting-approval' : p.state === 'held' ? 'held-by-rule' : p.state)));
		if (key === 'rest') return { word: 'Deployed', ink: 'text-fg-muted' };
		const lead = live.find((p) => stateKeyOf(p.state === 'approval' ? 'awaiting-approval' : p.state === 'held' ? 'held-by-rule' : p.state) === key) ?? live[0];
		return { word: key === 'failed' ? failedWord(!!lead.recovered) : STATE_WORD[key], ink: siteWordInk(lead) };
	};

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
				if (film) {
					const w = tierWord(ps.map((x) => x.p));
					if (w) Object.assign(cell, { word: w.word, wordInk: w.ink, wordSlot: SLOT });
				}
				return cell;
			})
		}))
	);
	const label = $derived(
		lanes.map((l) => (lanes.length > 1 ? l.label + ': ' : '') + l.cells.filter(Boolean).map((cell) => cell!.label + ' ' + cell!.sites!.map((x) => x.name + ' ' + x.word).join(', ')).join('; ')).join('. ')
	);
</script>

<div class="w-full min-w-0 {className}" class:cs-film={film} data-change-strip data-stages role="group" aria-label={label} data-strip-variant={film ? 'film' : undefined}>
	<div class="cs-strip min-w-0">
		{#if lanes.length > 1}
			<EnvRow {lanes} size="L" />
		{:else if lanes.length === 1}
			<EnvRow cells={lanes[0].cells.filter((x): x is EnvCell => !!x)} lane={lanes[0].key} size="L" variant={film ? 'film' : undefined} />
		{/if}
	</div>
	{#if film && stages.rollup.parts.length}
		<!-- the film's right edge of the strip (the App overview's "All environments" slot): where the change runs, counted once on the page -->
		<p class="cs-rollup t-ui-sm tabular-nums" data-strip-rollup>{#each stages.rollup.parts as part, i (part.text)}{#if i > 0}<span class="text-fg-subtle">{' · '}</span>{/if}<span class={i === 0 ? 'text-fg-muted' : hueInk(summaryInk(part.ink))}>{part.text}</span>{/each}</p>
	{/if}
</div>

<style>
	.cs-film { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: start; column-gap: 24px; row-gap: 8px; }
	.cs-rollup { margin: 0; line-height: 28px; white-space: nowrap; }
	@media (max-width: 639px) { .cs-film { grid-template-columns: minmax(0, 1fr); } .cs-rollup { line-height: 20px; } }
</style>
