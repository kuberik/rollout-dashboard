<svelte:options runes={true} />

<script lang="ts">
	/**
	 * /rollouts ALTERNATIVE r1 "Deployments feed" (?opt=r1), Vercel's deployments list. SPEC ADDENDUM (WHY.md §4, coordinator direction 2026-12-04).
	 * ROLE: the fleet's one feed of changes, newest trouble first. Who: the on-call (anything broken or stuck?), the developer (where is MY change?),
	 * the release owner (how much is moving?). New by design: the Fleet strip (no region on Home or /apps counts states with a 24h trend) and the
	 * feed row (R1Row: no existing row leads with the app glyph and ends in a progress track). References: Vercel Deployments for the row grammar
	 * (state one column, identity quiet, time right), Home's film rows + StopTrack for the track, Card (47 header, rollup) for both regions.
	 *
	 * RICH TOP, a Card "Fleet" with five constant-size tiles (the same size at 10 or 1,000 rows: a count and 24 bars):
	 *   [mark Failing  1]  [mark In flight  4]  [mark Waiting  2]  [mark Held  1]  [dot Landed 24h  9]
	 *   ||||||||||||||||    ||||||||||||||||     ||||||||||||||||    ||||||||||||||    ||||||||||||||||
	 *   word 12/500 muted, count 14/600, bars = hourly volume of when the members entered the state. Each tile jumps to its group.
	 * THE FEED, a Card "Deployments", three groups (Needs attention = failing, waiting, held / In flight / Landed, last 10), ONE row per change.
	 * Example row (1440, 48px, one line):
	 *   [BA] Trim the basket payload for mobile  #31 · Paul Stevens   basket-api   dev ✓ staging ✓ [prod]   ◐ Deploying · Stage 3   4m
	 *   glyph . title 14/500 + #PR . author 13 quiet | app 13 muted | track: passed = film dot + word, here = raised pill, ahead = dashed |
	 *   mark + state word 12/500 + short detail (12 subtle) | relative age, right, tabular (a failing row's Roll back replaces it on hover).
	 * Phone (390): title + age; app + state; the track. Counts are the rows each group lists; the banner's lead failure is the feed's first row.
	 * Not here: per-place rows, raw check names, At rest (that is /apps), per-deploy timelines, a fixed rail.
	 */
	import { ChartOutline, ListOutline } from 'flowbite-svelte-icons';
	import Card from '$lib/components/Card.svelte';
	import StatusMark from '$lib/components/StatusMark.svelte';
	import FilmMark from '$lib/components/home/film/FilmMark.svelte';
	import { now } from '$lib/stores/time';
	import { NOW } from '../data';
	import { r1Page, foldOf, type R1Tile } from './r1-model';
	import R1Row from './R1Row.svelte';
	import R1Spark from './R1Spark.svelte';
	import type { PageProps } from '../pages';

	let { state: hs }: PageProps = $props();
	const nowMs = $derived((void $now, NOW.getTime()));
	const P = $derived(r1Page(hs, nowMs));
	let open = $state<Record<string, boolean>>({});
	const MARK: Record<R1Tile['key'], 'failed' | 'deploying' | 'approval' | 'held' | 'done'> = { failing: 'failed', moving: 'deploying', waiting: 'approval', held: 'held', landed: 'done' };
	const TIP: Record<R1Tile['key'], string> = { failing: 'Entered Failing', moving: 'Started', waiting: 'Started waiting', held: 'Held since', landed: 'Landed' };
	const total = $derived(P.counts.failing + P.counts.moving + P.counts.waiting + P.counts.held);
</script>

<div class="w-full px-4 py-6 sm:px-6">
	<div class="flex min-w-0 flex-col gap-4" data-rollouts-page>
		<h1 class="sr-only">Rollouts</h1>

		<section data-section="fleet" data-fleet class="min-w-0">
			<Card icon={ChartOutline} title="Fleet" padded={false}>
				{#snippet rollup()}<span class="t-card-rollup tabular-nums text-fg-subtle">{total} live · 24h</span>{/snippet}
				<div class="fl" data-layout="sections" data-layout-reason="Fleet tiles: five different states, equal fluid columns">
					{#each P.tiles as t (t.key)}
						<a class="tile" href={t.href} data-tile={t.key} aria-label="{t.word} {t.count}">
							<span class="th"><span class="tm">{#if t.key === 'landed'}<FilmMark mark="done" />{:else}<StatusMark state={MARK[t.key] as never} />{/if}</span><span class="tw">{t.word}</span><span class="tc">{t.count}</span></span>
							<R1Spark bars={t.bars} tone={t.key === 'landed' ? 'success' : 'neutral'} label="{TIP[t.key]}, per hour, last 24 hours" />
						</a>
					{/each}
				</div>
			</Card>
		</section>

		<section data-section="feed" data-rollout-list class="min-w-0">
			{#if P.empty}
				<div class="empty" data-list-empty>
					<ListOutline class="h-5 w-5 text-fg-disabled" aria-hidden="true" />
					<p class="t-ui text-fg">No rollouts yet</p>
					<p class="t-meta text-fg-subtle">Rollouts appear here as soon as one is deployed.</p>
				</div>
			{:else}
				<Card icon={ListOutline} title="Deployments" padded={false}>
					{#snippet rollup()}<span class="t-card-rollup tabular-nums text-fg-subtle">{P.groups.reduce((n, g) => n + g.rows.length, 0)} changes</span>{/snippet}
					<div class="rg" data-row-grid>
						{#each P.groups as g (g.key)}
							{@const f = foldOf(g.rows)}
							<section class="gp" id={g.key === 'attention' ? 'attention' : g.key === 'moving' ? 'in-flight' : 'landed'} data-group={g.word}>
								<div class="gh"><span class="gt">{g.word}</span><span class="gn">{g.rows.length}</span>{#if g.tally.length}<span class="gr">{g.tally.join(' · ')}</span>{/if}</div>
								<ul class="rows">{#each open[g.key] ? g.rows : f.shown as r (r.key)}<R1Row item={r} />{/each}</ul>
								{#if f.more}<div class="more"><button type="button" class="nav-link t-meta" aria-expanded={!!open[g.key]} onclick={() => (open[g.key] = !open[g.key])}>{open[g.key] ? 'Show fewer' : `${f.more} more`}</button></div>{/if}
							</section>
						{/each}
					</div>
				</Card>
			{/if}
		</section>
	</div>
</div>

<style>
	section { scroll-margin-top: 16px; }
	.fl { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
	.tile { display: flex; flex-direction: column; gap: 10px; padding: 12px 16px 14px; min-width: 0; border-top: 1px solid var(--k-line-subtle); color: inherit; text-decoration: none; }
	.tile:nth-child(-n+2) { border-top: 0; }
	.tile:nth-child(even) { border-left: 1px solid var(--k-line-subtle); }
	.tile:nth-child(5) { grid-column: 1 / -1; border-left: 0; }
	.tile:hover { background: var(--k-hover); }
	.tile:focus-visible { outline: 2px solid var(--k-focus); outline-offset: -2px; }
	.th { display: flex; align-items: center; gap: 8px; min-width: 0; }
	.tm { display: inline-grid; flex: none; }
	.tw { font-size: 12px; line-height: 16px; font-weight: 500; color: var(--k-fg-muted); white-space: nowrap; }
	.tc { margin-left: auto; font-size: 14px; line-height: 20px; font-weight: 600; color: var(--k-fg); font-variant-numeric: tabular-nums; }
	@container (min-width: 720px) {
		.fl { grid-template-columns: repeat(5, minmax(0, 1fr)); }
		.tile, .tile:nth-child(-n+2) { border-top: 0; }
		.tile, .tile:nth-child(even), .tile:nth-child(5) { border-left: 1px solid var(--k-line-subtle); grid-column: auto; }
		.tile:first-child { border-left: 0; }
	}
	.gh { display: flex; align-items: baseline; gap: 8px; padding: 14px 16px 8px; font-size: 12px; line-height: 16px; font-weight: 600; color: var(--k-fg-muted); }
	.gn { font-weight: 400; color: var(--k-fg-subtle); font-variant-numeric: tabular-nums; }
	.gr { margin-left: auto; font-weight: 500; color: var(--k-fg-subtle); }
	.gp + .gp { border-top: 1px solid var(--k-line-subtle); }
	.rows { display: grid; grid-template-columns: minmax(0, 1fr); list-style: none; margin: 0; padding: 0; }
	.more { padding: 8px 16px 12px 48px; border-top: 1px solid var(--k-line-subtle); }
	.empty { display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 32px 16px; text-align: center; border: 1px solid var(--k-line); border-radius: 8px; }
	.empty p { margin: 0; }
	@container (max-width: 600px) { .gh { padding: 12px 12px 4px; } .more { padding-left: 12px; } }
	@container (min-width: 720px) {
		.rg { display: grid; column-gap: 16px; grid-template-columns: [s] 0px [gl] 20px [ti] minmax(0, 1fr) [ap] fit-content(11rem) [tk] max-content [sn] fit-content(16rem) [en] max-content [x] 0px [e]; }
		.rg > .gp, .rg .rows { grid-column: 1 / -1; display: grid; grid-template-columns: subgrid; }
		.rg > .gp > * { grid-column: 1 / -1; }
	}
</style>
