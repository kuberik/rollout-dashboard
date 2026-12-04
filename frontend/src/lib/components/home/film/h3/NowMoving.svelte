<script lang="ts">
	/**
	 * NOW MOVING (Home h3, lane A). Role: "is anything moving right now, and how far has it got?"
	 * Reference: the Progress tab's canvas (new/stages/Stages.svelte), the landing film's Progress frame. It IS that canvas, for ONE live
	 * rollout (the product's own `stagesOf`), so nothing here is a lookalike; Stages takes only the additive props `title`, `icon`,
	 * `fill={false}`, `height`, `picker={false}` and a `rollup` snippet. New by design: only the calm state (a Card with the same canvas and
	 * height, so Home does not jump), which borrows its proportions from the Card header and the canvas-dots ground.
	 * No bake countdown: StagePlace carries no bake clock and the canvas has no slot for one, so none is drawn.
	 */
	import { ChevronRightOutline, ChevronDoubleRightOutline } from 'flowbite-svelte-icons';
	import Stages from '$lib/components/new/stages/Stages.svelte';
	import Card from '$lib/components/Card.svelte';
	import { stagesOf } from '$lib/components/new/stages/stages-model';
	import { href } from '$lib/paths';
	import type { HomeState } from '$lib/components/new/data';
	import type { HomeFilm } from '../home-film';
	import { nowMoving, movingEnvOnly } from './now-moving';

	let { hs, F }: { hs: HomeState; F: HomeFilm } = $props();
	const M = $derived(nowMoving(hs, F));
	const full = $derived(M.pick ? stagesOf({ kind: 'app', app: M.pick.app, release: null }, hs) : null);
	const one = $derived(full ? movingEnvOnly(full) : null);
	const stages = $derived(one?.stages ?? null);
	/** the canvas fits its content (no fixed height); the calm card keeps a short fixed ground */
	const CALM = 160;
</script>

{#if M.pick && stages}
	<Stages {stages} title="Now moving" icon={ChevronDoubleRightOutline} fill={false} picker={false} entry={false} compact envTag={!one?.lone} class="min-w-0">
		{#snippet rollup()}
			<span class="t-card-rollup flex min-w-0 max-w-[calc(100cqw-140px)] items-baseline justify-end gap-x-1 whitespace-nowrap tabular-nums text-fg-muted" data-now-moving-rollup>
				<a href={href(`/apps/${M.pick!.app}/progress`)} class="relative min-w-0 truncate font-semibold text-fg after:absolute after:-inset-y-3.5 after:inset-x-0 after:content-[''] hover:underline" data-now-moving-app>{M.pick!.app}</a>
				{#if stages.release}<span class="shrink-0 text-fg-muted" data-now-moving-build>{stages.release}</span>{/if}
				{#if M.more > 0}<span class="shrink-0 text-fg-disabled" aria-hidden="true">·</span><a href={href('/rollouts?state=in-flight')} class="nav-link relative shrink-0 after:absolute after:-inset-y-3.5 after:inset-x-0 after:content-['']" data-now-moving-more>+{M.more} more<ChevronRightOutline class="h-3.5 w-3.5" aria-hidden="true" /></a>{/if}
			</span>
		{/snippet}
	</Stages>
{:else}
	<Card icon={ChevronDoubleRightOutline} title="Now moving" padded={false} class="min-w-0">
		<div class="canvas-dots flex flex-col items-center justify-center gap-1 rounded-b-[7px] px-4 text-center" style="height: {CALM}px" data-now-moving-calm>
			<span class="text-[14px] font-medium text-fg">Nothing moving</span>
			{#if M.calm}<a href={href(M.calm.href)} class="t-meta text-fg-muted hover:underline" data-now-moving-last>{M.calm.app} · deployed {M.calm.age} ago</a>{/if}
		</div>
	</Card>
{/if}
