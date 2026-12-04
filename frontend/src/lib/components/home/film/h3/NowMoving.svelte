<script lang="ts">
	/**
	 * NOW MOVING (Home h3, lane A). Role: "is anything moving right now, and how far has it got?"
	 * Reference: the Progress tab's canvas (new/stages/Stages.svelte), the landing film's Progress frame. It IS that canvas, for ONE live
	 * rollout (the product's own `stagesOf`), so nothing here is a lookalike; Stages takes only the additive props `title`, `icon`,
	 * `fill={false}`, `height`, `picker={false}` and a `rollup` snippet. New by design: only the calm state (a Card with the same canvas and
	 * height, so Home does not jump), which borrows its proportions from the Card header and the canvas-dots ground.
	 * r4 (one fact once, density): the next wave's countdown is drawn ON the tiles it starts (Stages `waitWord`, the shared Countdown) and Up next
	 * drops that wave row (HomeH3 hands both the same `nowMoving` pick); the rollup no longer says "+N more" (Fleet's Moving count says it).
	 */
	import { ChevronDoubleRightOutline } from 'flowbite-svelte-icons';
	import Stages from '$lib/components/new/stages/Stages.svelte';
	import Card from '$lib/components/Card.svelte';
	import { stagesOf } from '$lib/components/new/stages/stages-model';
	import { href } from '$lib/paths';
	import type { HomeState } from '$lib/components/new/data';
	import type { HomeFilm } from '../home-film';
	import { nowMoving, movingEnvOnly, nextWaveHrefs, type NowMoving as NowMovingT } from './now-moving';
	import { collectUpNext } from './up-next';
	import Countdown from './Countdown.svelte';

	let { hs, F, moving = undefined }: { hs: HomeState; F: HomeFilm; /** HomeH3 derives it once (Up next reads the same pick, so its wave row is gone on first paint) */ moving?: NowMovingT } = $props();
	const M = $derived(moving ?? nowMoving(hs, F));
	const full = $derived(M.pick ? stagesOf({ kind: 'app', app: M.pick.app, release: null }, hs) : null);
	const one = $derived(full ? movingEnvOnly(full) : null);
	const stages = $derived(one?.stages ?? null);
	/* the next wave's start: Up next's own wave event for this app (one source), drawn on that wave's waiting tiles */
	const wave = $derived(M.pick ? (collectUpNext(hs, F, 1000).rows.find((r) => r.kind === 'wave' && r.app === M.pick!.app) ?? null) : null);
	const nextHrefs = $derived(stages && wave ? nextWaveHrefs(stages, wave.tier) : new Set<string>());
	const waitWord = $derived(wave ? { when: (p: { href: string }) => (nextHrefs.has(p.href) ? wave.at : null), word: startsIn } : undefined);
	/** the canvas fits its content (no fixed height); the calm card keeps a short fixed ground */
	const CALM = 160;
</script>

{#snippet startsIn(at: number)}<span class="inline-flex items-baseline gap-1" data-next-wave>Starts<Countdown {at} done="Starting" /></span>{/snippet}

{#if M.pick && stages}
	<Stages {stages} title="Now moving" icon={ChevronDoubleRightOutline} fill={false} picker={false} entry={false} compact envTag={!one?.lone} {waitWord} class="min-w-0">
		{#snippet rollup()}
			<span class="t-card-rollup flex min-w-0 max-w-[calc(100cqw-140px)] items-baseline justify-end gap-x-1 whitespace-nowrap tabular-nums text-fg-muted" data-now-moving-rollup>
				<a href={href(`/apps/${M.pick!.app}/progress`)} class="relative min-w-0 truncate font-semibold text-fg after:absolute after:-inset-y-3.5 after:inset-x-0 after:content-[''] hover:underline" data-now-moving-app>{M.pick!.app}</a>
				{#if stages.release}<span class="shrink-0 text-fg-muted" data-now-moving-build>{stages.release}</span>{/if}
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
