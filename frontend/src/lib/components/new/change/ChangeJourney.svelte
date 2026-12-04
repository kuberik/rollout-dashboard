<script lang="ts">
	/**
	 * change-page-why (`?opt=why`, 2026-12-03) — "JOURNEY": the change's way from merge to production as FOUR fixed milestones (Merged, Built,
	 * First deploy, Production), each with its time since the merge.
	 * ROLE: "how far has it got, and how long did it take?" without a per-deploy list (FILM-BAR §5c: the same size for a change that deployed 3
	 * times or 300; the per-deploy story is /activity's). It replaces the History spine and the Summary timings behind `?opt=why`.
	 * WHY NOT a new drawing: it IS the rollout Overview's Deployment pipeline card (the film's pipeline): 48px step rows, PipeMark on a 2px
	 * connector through a 16px mark column (green leaving a finished step), the step name at t-body and its fact in subtle meta after " · ".
	 * ONE RULE (round 2): the green check means the milestone SUCCEEDED, nothing else; a milestone that failed, waits or was rolled back draws
	 * the same FilmMark as the place rows above (failed, held, approval, the rollback's undo disc, checking, deploying).
	 * r5 (binding R4A-2, R4B-5): the rail is NEUTRAL (hue lives only on the marks; a finished step's rail is the strong hairline), the rows are
	 * the film's 32px, and the row has a FIXED MEASURE (the age sits in a column right after the longest step name, not 1000px away at the card's
	 * edge). A STATE age (a step that failed, waits, holds or was rolled back) that the banner or a Where row already prints (`hide`) is not repeated; a finished step's time is its own event and stays.
	 */
	import Card from '$lib/components/Card.svelte';
	import PipeMark from '$lib/components/PipeMark.svelte';
	import FilmMark from '$lib/components/home/film/FilmMark.svelte';
	import { ChevronDoubleRightOutline } from 'flowbite-svelte-icons';
	import type { Milestone } from './where-model';

	let { steps, hide = [], class: className = '' }: { steps: Milestone[]; /** ages already printed on the page (the banner's, the Where rows') */ hide?: string[]; class?: string } = $props();
	const timeOf = (s: Milestone): string | null => (s.time && s.mark !== 'done' && s.mark !== 'pending' && hide.includes(s.time) ? null : s.time);
	const done = $derived(steps.filter((s) => s.mark === 'done').length);
</script>

<Card icon={ChevronDoubleRightOutline} title="Journey" verdict="{done} of {steps.length} steps" padded={false} class="min-w-0 {className}">
	<ol class="jr" data-journey>
		{#each steps as s, i (s.key)}
			{@const t = timeOf(s)}
			<li class="jr-row" data-journey-step={s.key} data-journey-mark={s.mark}>
				{#if i > 0}<span aria-hidden="true" class="jr-line jr-above" class:jr-done={steps[i - 1].mark === 'done'}></span>{/if}
				{#if i < steps.length - 1}<span aria-hidden="true" class="jr-line jr-below" class:jr-done={s.mark === 'done'}></span>{/if}
				<span class="jr-mark relative z-[1] inline-flex" data-where-mark={s.mark}>{#if s.mark === 'done' || s.mark === 'pending'}<PipeMark state={s.mark} />{:else}<FilmMark mark={s.mark} />{/if}</span>
				<span class="jr-name t-body min-w-0 truncate text-fg">{s.name}{#if s.fact}<span class="t-meta text-fg-subtle">{' · '}<span class={s.factMono ? 't-code-sm' : ''}>{s.fact}</span></span>{/if}</span>
				{#if t}<span class="jr-time t-meta whitespace-nowrap tabular-nums text-fg-subtle" data-journey-time>{t}</span>{/if}
			</li>
		{/each}
	</ol>
</Card>

<style>
	/* DeploymentPipelineCard's connector, verbatim: 2px through the mark column's centre (16 + 8 - 1), 8px short of each mark */
	.jr-line { position: absolute; left: 23px; width: 2px; background-color: var(--k-line); pointer-events: none; }
	.jr-above { top: 0; height: calc(50% - 8px); }
	.jr-below { top: calc(50% + 8px); bottom: 0; }
	.jr-done { background-color: var(--k-line-strong); }
	/* 16 edge | 16 mark + 12 | the step names (as wide as the longest) | 24 | the age | 1fr | 16 edge; every row is a subgrid, so the ages share one x */
	.jr { display: grid; grid-template-columns: 16px 28px minmax(0, max-content) 24px max-content minmax(0, 1fr) 16px; padding: 8px 0; }
	.jr-row { position: relative; display: grid; grid-template-columns: subgrid; grid-column: 1 / -1; align-items: center; min-height: 32px; }
	.jr-mark { grid-column: 2; }
	.jr-name { grid-column: 3; }
	.jr-time { grid-column: 5; }
</style>
