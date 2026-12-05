<svelte:options runes={true} />

<script lang="ts">
	/**
	 * /ROLLOUTS r2 "BY STAGE" (exp/rollouts-improve, 2026-12-04; WHY.md section 5; coordinator: "the film pipeline is the spine").
	 * The release owner's question: "what is in each env, and what is about to move".
	 *
	 * SPEC ADDENDUM
	 *   Page      sr-only h1 "Rollouts" (the navbar says it) . rich top . spine . stage cards. No banner: the failing lead is the queue's first row.
	 *   Rich top  two cards, equal fluid columns (data-layout=sections), stacked below 1024:
	 *     "Next deploy window"  verdict = the window's name; body = "Opens in 1h 12m" (14/600) . quiet "Mon 09:00" ; "Holds" + the env chips it holds ;
	 *                           a stack of the queued apps' glyphs (max 6, "+N") . "3 queued". Closed without a clock: "No reopening time". No window: "Open".
	 *     "Needs a person"      Home h2b queue, max 3: mark . glyph . app . ENV . fact . age. The failing lead is first and carries the page's ONE
	 *                           primary Roll back. Verdict "1 failing . 2 to approve". "+N more" counts what the cap hides (those rows are in their stage).
	 *   Spine     the film env strip, one pill per tier the fleet has, in order: dev -- test -- staging -- prod, each tier word + the stage's health mark
	 *             (the worst item). Anchors to its card. No counts (the cards say them once).
	 *   Stage     one Card per tier in pipeline order. Header: grid icon . "Staging" . right rollup: health mark . "4 changes" . "12 at rest".
	 *             Rows (44px, R2Row), most urgent first, capped 6 with "N more" (a fold never hides one row):
	 *               [mark] [glyph] Fix inventory hold expiry race  checkout-api      Checking . 3 min left   25m
	 *             Nothing moving: one quiet line "Nothing moving". Cards sit in a fluid grid: 1 column, 2 from 1800, 4 from 3200, so a row is always one line (different stages =
	 *             different content, so it is a sections grid, never one list split).
	 *   Numbers   a change in two stages is one row in each (its places differ); the stage header counts its own rows.
	 *
	 * REFERENCE: Home h2b's queue (rows), the film env strip (StopTrack pills), Card (47px header + rollup) for every stage and top card, ChangeRowItem
	 * for the change row's voice. NEW BY DESIGN: the window card (no existing surface counts down to a window) and the spine (a navigation strip of
	 * pills; StopTrack draws one change's path, not a fleet's), both built from the film's pill geometry (24 tall, radius 6, hairline joins).
	 */
	import { GridOutline, ClockOutline, BellRingOutline } from 'flowbite-svelte-icons';
	import Card from '$lib/components/Card.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import AppGlyph from '$lib/components/AppGlyph.svelte';
	import FilmMark from '$lib/components/home/film/FilmMark.svelte';
	import { envTheme } from '../rollout-view';
	import { NOW } from '../data';
	import { formatWhen } from '$lib/display-time';
	import R2Row from './R2Row.svelte';
	import R2Ask from './R2Ask.svelte';
	import { r2Page, countdown, shown } from './r2-model';
	import type { PageProps } from '../pages';

	let { state: hs }: PageProps = $props();
	const P = $derived(r2Page(hs));
	let tick = $state(NOW.getTime());
	$effect(() => {
		const t = setInterval(() => (tick = NOW.getTime()), 30_000);
		return () => clearInterval(t);
	});
	const W = $derived(P.window);
	const opens = $derived(countdown(W.opensAt, tick));
	const opensAt = $derived(W.opensAt ? formatWhen(W.opensAt, new Date(tick)).clock : '');
	const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);
	let openAll = $state<Record<string, boolean>>({});
	const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
	const nFail = $derived(P.stages.reduce((n, s) => n + s.failing, 0));
	const nWait = $derived(P.stages.reduce((n, s) => n + s.waiting, 0));
	const failingAsks = $derived(P.queue.rows.filter((a) => a.mark === 'failed').length);
	const queueVerdict = $derived(P.queue.total ? ([nFail ? `${nFail} failing` : '', nWait ? `${nWait} to approve` : ''].filter(Boolean).join(' \u00b7 ') || plural(P.queue.total, 'ask')) : 'All clear');
</script>

<div class="w-full px-4 py-6 sm:px-6">
	<div class="flex min-w-0 flex-col gap-6" data-rollouts-page data-r2>
		<h1 class="sr-only">Rollouts</h1>

		<div class="top" data-layout="sections" data-r2-top>
			<section class="min-w-0" data-section="window" data-r2-window>
				<Card icon={ClockOutline} title="Next deploy window" verdict={W.state === 'closed' ? (W.name ?? 'Closed') : 'Open'} verdictTone={W.state === 'closed' ? 'held' : 'good'} class="h-full">
					{#if W.state === 'closed'}
						<div class="wn">
							<p class="wn-t"><FilmMark mark="held" label="Closed" /><span class="wn-c tabular-nums" data-window-clock>{opens ? (opens === 'now' ? 'Opens now' : `Opens in ${opens}`) : 'No reopening time'}</span>{#if opensAt}<span class="wn-q">{opensAt.replace(/^opens\s+/, '')}</span>{/if}</p>
							<div class="wn-r">
								<span class="wn-q">Holds</span>
								{#each W.tiers as t (t)}<Chip role="env" theme={envTheme(t)} label={t} wide />{/each}
								<span class="wn-q wn-cnt tabular-nums">{W.queued} queued</span>
							</div>
							{#if W.items.length}
								<ul class="wn-l" data-window-queued>{#each W.items as it (it.key)}<li class="wn-i"><AppGlyph name={it.app} size={20} /><a href={it.href} class="tap-link wn-n">{it.title}</a></li>{/each}</ul>
								{#if W.queued > W.items.length}<p class="wn-q">+{W.queued - W.items.length} more</p>{/if}
							{/if}
						</div>
					{:else}
						<div class="wn">
							<p class="wn-t"><FilmMark mark="done" label="Open" /><span class="wn-c">Nothing held by a window</span></p>
							<div class="wn-r">{#each P.stages as s (s.tier)}<Chip role="env" theme={envTheme(s.tier)} label={s.tier} wide />{/each}</div>
						</div>
					{/if}
				</Card>
			</section>

			<section class="min-w-0" data-section="needs" data-r2-needs>
				<Card icon={BellRingOutline} title="Needs a person" verdict={queueVerdict} verdictTone={failingAsks ? 'adverse' : P.queue.total ? 'held' : 'good'} padded={false} class="h-full">
					{#if P.queue.rows.length}
						<ul class="qa-rows" data-r2-queue>{#each P.queue.rows as a, i (a.key)}<R2Ask ask={a} lead={i === 0} />{/each}</ul>
						{#if P.queue.more}<p class="qa-more t-meta" data-queue-more>+{P.queue.more} more</p>{/if}
					{:else}
						<p class="calm t-meta">Nothing needs a person</p>
					{/if}
				</Card>
			</section>
		</div>

		{#if P.stages.length}
			<nav class="spine" aria-label="Stages" data-r2-spine>
				{#each P.stages as s, i (s.tier)}
					{#if i > 0}<span class="sp-join" class:sp-join--done={s.mark !== 'done' || P.stages[i - 1].mark !== 'done'} aria-hidden="true"></span>{/if}
					<a class="sp-pill" href="#stage-{s.tier}" data-spine={s.tier}><span class="sp-t">{s.tier}</span><FilmMark mark={s.mark} label={s.mark} /></a>
				{/each}
			</nav>
		{/if}

		{#if P.stages.length}
			<div class="stages" data-layout="sections" data-r2-stages>
				{#each P.stages as s (s.tier)}
					{@const list = shown(s.items, !!openAll[s.tier])}
					<section class="min-w-0" id="stage-{s.tier}" data-section="stage" data-stage={s.tier}>
						<Card icon={GridOutline} title={cap(s.tier)} padded={false} class="h-full">
							{#snippet rollup()}
								<span class="rl t-meta"><FilmMark mark={s.mark} label={s.mark === 'done' ? 'Quiet' : s.mark} />{#if s.total}<span>{plural(s.total, 'change')}</span>{/if}{#if s.atRest}<span>{s.atRest} at rest</span>{/if}</span>
							{/snippet}
							{#if s.items.length}
								<ul class="r2-rows" data-rollout-list>{#each list as it (it.key)}<R2Row item={it} />{/each}</ul>
								{#if s.items.length > list.length || openAll[s.tier]}
									{#if s.items.length > list.length || s.items.length > 7}<div class="more"><button type="button" class="nav-link t-meta" aria-expanded={!!openAll[s.tier]} onclick={() => (openAll = { ...openAll, [s.tier]: !openAll[s.tier] })}>{openAll[s.tier] ? 'Show fewer' : `${s.items.length - list.length} more`}</button></div>{/if}
								{/if}
							{:else}
								<p class="calm t-meta" data-stage-empty>Nothing moving</p>
							{/if}
						</Card>
					</section>
				{/each}
			</div>
		{:else}
			<section data-list-empty class="calm t-meta"><p>No rollouts yet</p></section>
		{/if}
	</div>
</div>

<style>
	.top { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; }
	@media (min-width: 1024px) { .top { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); } }
	.stages { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; align-items: start; }
	@media (min-width: 1800px) { .stages { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
	@media (min-width: 3200px) { .stages { grid-template-columns: repeat(4, minmax(0, 1fr)); } }
	.qa-rows, .r2-rows { list-style: none; margin: 0; padding: 0; container-type: inline-size; }
	.qa-more { margin: 0; padding: 8px 16px 12px; color: var(--k-fg-subtle); border-top: 1px solid var(--k-line-subtle); }
	.calm { margin: 0; padding: 16px; color: var(--k-fg-subtle); }
	.more { padding: 4px 16px 8px; border-top: 1px solid var(--k-line-subtle); }
	.more .nav-link { min-height: 44px; display: inline-flex; align-items: center; }
	.rl { display: inline-flex; align-items: center; gap: 8px; color: var(--k-fg-muted); white-space: nowrap; }
	/* window */
	.wn { display: flex; flex-direction: column; gap: 12px; }
	.wn-t { margin: 0; display: flex; align-items: center; gap: 8px; }
	.wn-c { font-size: 14px; font-weight: 600; line-height: 20px; color: var(--k-fg); }
	.wn-q { font-size: 13px; color: var(--k-fg-muted); }
	.wn-r { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
	.wn-cnt { margin-left: auto; }
	.wn-l { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; }
	.wn-i { display: flex; align-items: center; gap: 12px; min-height: 40px; border-top: 1px solid var(--k-line-subtle); font-size: 14px; font-weight: 500; }
	.wn-n { color: var(--k-fg); min-width: 0; overflow-wrap: anywhere; }
	/* spine: the film strip's pill geometry (StopTrack row: 24 tall, radius 6, hairline joins) */
	.spine { display: flex; align-items: center; min-width: 0; }
	.sp-pill { display: inline-flex; align-items: center; gap: 8px; height: 28px; padding: 0 10px 0 12px; border-radius: 6px; background: var(--k-surface); border: 1px solid var(--k-line-strong); color: var(--k-fg); font-size: 13px; font-weight: 500; white-space: nowrap; box-shadow: 0 1px 2px color-mix(in oklab, var(--k-fg) 8%, transparent); position: relative; }
	.sp-pill::after { content: ''; position: absolute; inset: -8px -2px; }
	.sp-pill:hover { background: var(--k-hover); }
	.sp-pill:focus-visible { outline: 2px solid var(--k-focus); outline-offset: 2px; }
	.sp-join { flex: 1 1 16px; max-width: 64px; min-width: 8px; height: 1px; background: var(--k-line); }
	.sp-join--done { background: var(--k-line-strong); }
	@media (max-width: 639.98px) { .sp-pill { padding: 0 8px; gap: 6px; } .sp-pill::after { inset: -8px -2px; } }
</style>
