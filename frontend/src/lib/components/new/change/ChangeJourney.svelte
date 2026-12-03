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
	 */
	import Card from '$lib/components/Card.svelte';
	import PipeMark from '$lib/components/PipeMark.svelte';
	import FilmMark from '$lib/components/home/film/FilmMark.svelte';
	import { ChevronDoubleRightOutline } from 'flowbite-svelte-icons';
	import type { Milestone } from './where-model';

	let { steps, class: className = '' }: { steps: Milestone[]; class?: string } = $props();
	const done = $derived(steps.filter((s) => s.mark === 'done').length);
</script>

<Card icon={ChevronDoubleRightOutline} title="Journey" verdict="{done} of {steps.length} steps" padded={false} class="min-w-0 {className}">
	<ol data-journey>
		{#each steps as s, i (s.key)}
			<li class="relative" data-journey-step={s.key} data-journey-mark={s.mark}>
				{#if i > 0}<span aria-hidden="true" class="jr-line jr-above" class:jr-done={steps[i - 1].mark === 'done'}></span>{/if}
				{#if i < steps.length - 1}<span aria-hidden="true" class="jr-line jr-below" class:jr-done={s.mark === 'done'}></span>{/if}
				<div class="flex min-h-12 items-center gap-3 py-2 pl-4 pr-4">
					<span class="relative z-[1] inline-flex" data-where-mark={s.mark}>{#if s.mark === 'done' || s.mark === 'pending'}<PipeMark state={s.mark} />{:else}<FilmMark mark={s.mark} />{/if}</span>
					<span class="t-body min-w-0 flex-1 text-fg">{s.name}{#if s.fact}<span class="t-meta text-fg-subtle">{' · '}<span class={s.factMono ? 't-code-sm' : ''}>{s.fact}</span></span>{/if}</span>
					{#if s.time}<span class="t-meta whitespace-nowrap tabular-nums text-fg-subtle" data-journey-time>{s.time}</span>{/if}
				</div>
			</li>
		{/each}
	</ol>
</Card>

<style>
	/* DeploymentPipelineCard's connector, verbatim: 2px through the mark column's centre (16 + 8 - 1), 8px short of each mark */
	.jr-line { position: absolute; left: 23px; width: 2px; background-color: var(--k-line); pointer-events: none; }
	.jr-above { top: 0; height: calc(50% - 8px); }
	.jr-below { top: calc(50% + 8px); bottom: 0; }
	.jr-done { background-color: color-mix(in oklab, var(--k-success-solid) 75%, var(--k-surface)); }
</style>
