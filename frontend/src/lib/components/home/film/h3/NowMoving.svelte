<script lang="ts">
	/**
	 * NOW MOVING (Home h3, lane A). Role: "is anything moving right now, and how far has it got?"
	 * Reference: the Progress tab's canvas (new/stages/Stages.svelte), the landing film's Progress frame. It IS that canvas, for ONE live
	 * rollout (the product's own `stagesOf`), so nothing here is a lookalike; Stages takes only the additive props `title`, `icon`,
	 * `fill={false}`, `height`, `picker={false}` and a `rollup` snippet. New by design: only the calm state (a Card with the same canvas and
	 * height, so Home does not jump), which borrows its proportions from the Card header and the canvas-dots ground.
	 * No bake countdown: StagePlace carries no bake clock and the canvas has no slot for one, so none is drawn.
	 */
	import { PlayOutline, ChevronRightOutline } from 'flowbite-svelte-icons';
	import Stages from '$lib/components/new/stages/Stages.svelte';
	import Card from '$lib/components/Card.svelte';
	import { stagesOf } from '$lib/components/new/stages/stages-model';
	import { href } from '$lib/paths';
	import type { HomeState } from '$lib/components/new/data';
	import type { HomeFilm } from '../home-film';
	import { nowMoving, placesRollup } from './now-moving';

	let { hs, F }: { hs: HomeState; F: HomeFilm } = $props();
	/** the canvas's height at Home: the film's place tiles (100 units x 0.8) with the env chip and the wave labels fit without a scroll */
	const HEIGHT = 290;
	const M = $derived(nowMoving(hs, F));
	const stages = $derived(M.pick ? stagesOf({ kind: 'app', app: M.pick.app, release: null }, hs) : null);
	const R = $derived(placesRollup(stages?.rollup.parts[0]?.text));
</script>

{#if M.pick && stages}
	<Stages {stages} title="Now moving" icon={PlayOutline} fill={false} height={HEIGHT} picker={false} class="min-w-0">
		{#snippet rollup()}
			<span class="t-card-rollup flex min-w-0 max-w-[calc(100cqw-140px)] items-baseline justify-end gap-x-1 whitespace-nowrap tabular-nums text-fg-muted" data-now-moving-rollup>
				<a href={href(`/apps/${M.pick!.app}/progress`)} class="min-w-0 truncate font-semibold text-fg hover:underline" data-now-moving-app>{M.pick!.app}</a>
				{#if R}<span class="shrink-0 max-sm:hidden">{R.build} ·</span><span class="shrink-0">{R.n} of {R.m}<span class="max-sm:hidden">{" "}places</span></span>{/if}
				{#if M.more > 0}<span class="shrink-0 text-fg-disabled" aria-hidden="true">·</span><a href={href('/rollouts?state=in-flight')} class="nav-link shrink-0" data-now-moving-more>+{M.more}<span class="max-sm:hidden">{" "}moving</span><ChevronRightOutline class="h-3.5 w-3.5" aria-hidden="true" /></a>{/if}
			</span>
		{/snippet}
	</Stages>
{:else}
	<Card icon={PlayOutline} title="Now moving" padded={false} class="min-w-0">
		<div class="canvas-dots flex flex-col items-center justify-center gap-1 rounded-b-[7px] px-4 text-center" style="height: {HEIGHT}px" data-now-moving-calm>
			<span class="text-[14px] font-medium text-fg">Nothing moving</span>
			{#if M.calm}<a href={href(M.calm.href)} class="t-meta text-fg-muted hover:underline" data-now-moving-last>{M.calm.app} · deployed {M.calm.age} ago</a>{/if}
		</div>
	</Card>
{/if}
