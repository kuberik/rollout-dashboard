<svelte:options runes={true} />

<script lang="ts">
	/**
	 * /ROLLOUTS ALTERNATIVE r3, "Needs you / Moving / Settled" (?opt=r3; WHY.md §6). Role: the on-call's five-second read, drawn the way Home is:
	 * the one thing that needs a person, then what is moving, then the calm rest.
	 *
	 * SPEC ADDENDUM (exact anatomy)
	 *  1. Needs you   Home's own NeedsSpotlight, unchanged, over the same homeFilm(hs).needs: the top ask as a Spotlight (AppGlyph 32 · app · build
	 *                 / change · Roll back, the page's one action) with the film env strip (pills dev > prod, the failed place marked, the
	 *                 short reason and age), and the other asks as a one-line queue (3, then "+N more"). Calm: the card is absent, Moving leads.
	 *  2. Moving      one Card "Moving", rollup "N in flight", one 52px row per change, capped 8:
	 *                 `(pie) [glyph] Trim the basket payload for mobile   basket-api   dev * > [staging o Deploying] > prod   Deploying 3 min left   4m`
	 *                 the mark is a live pie while a check runs; the track is Home's StopTrack (done stops bare dots, the place the change is at raised
	 *                 and named, the stops ahead hollow); the state word + clock sit right of it; age far right. Phone: title+age, app, state, track.
	 *  3. Settled     one Card "Settled", rollup "N on hold · N apps at rest": On hold = waiting and held changes (44px, the same row with the gate
	 *                 on the track hairline), capped 6; At rest = one 40px line per app (glyph · app · its places · sentence · age), laggards first, capped 8.
	 *  4. Aside       Recent deploys (RecentLanded: one line per landed place) and Deploy cadence (R3Cadence: per app, 14 days). From 1800px a FLUID
	 *                 column (5fr | 2fr, data-layout="aside-fluid"); below, they follow the lists.
	 * NEW BY DESIGN: R3Row (a list row whose "where" is the film track, not env chips: ChangeRowItem cannot draw it) and R3Cadence (main's removed
	 * rail card, re-hosted). Everything else is Home's or /rollouts' own: Card, NeedsSpotlight, StopTrack, StatusMark, AppGlyph, RecentLanded.
	 */
	import { ArrowRightOutline, CheckCircleOutline, ExclamationCircleOutline } from 'flowbite-svelte-icons';
	import Card from '$lib/components/Card.svelte';
	import AppGlyph from '$lib/components/AppGlyph.svelte';
	import NeedsSpotlight from '$lib/components/home/film/h2b/NeedsSpotlight.svelte';
	import RecentLanded from '../rollouts/RecentLanded.svelte';
	import R3Row from './R3Row.svelte';
	import R3Cadence from './R3Cadence.svelte';
	import { r3Model } from './r3-model';
	import type { PageProps } from '../pages';

	let { state: hs }: PageProps = $props();
	const M = $derived(r3Model(hs));
	const settledRollup = $derived([M.counts.parked ? `${M.counts.parked} on hold` : '', M.counts.rest ? `${M.counts.rest} app${M.counts.rest === 1 ? '' : 's'} at rest` : ''].filter(Boolean).join(' · '));
</script>

<div class="w-full px-4 py-6 max-sm:pt-4 sm:px-6" data-rollouts-page data-page="rollouts-r3">
	<h1 class="sr-only">Rollouts</h1>
	{#if M.empty}
		<section class="r3-empty" data-list-empty><p class="t-ui text-fg">No rollouts yet</p><p class="t-meta text-fg-subtle">Rollouts appear here once one is deployed.</p></section>
	{:else}
	<div class="r3-split" data-layout="aside-fluid" data-layout-reason="Recent deploys and Deploy cadence: what landed and how often, beside the lists of what needs you and what moves (different content)">
		<div class="r3-main">
			{#if M.film.needs.length}<section data-r3-needs><NeedsSpotlight F={M.film} /></section>{/if}

			{#if M.failing.total}
				<section data-r3-failing>
					<Card icon={ExclamationCircleOutline} title="Also failing" padded={false}>
						{#snippet rollup()}<span class="t-meta tabular-nums text-fg-subtle">{M.failing.total} failing</span>{/snippet}
						<div class="r3-cq"><ul class="r3-rows r3-rows--wide">{#each M.failing.shown as it (it.row.key)}<R3Row item={it} dense />{/each}</ul></div>
						{#if M.failing.more}<div class="r3-more"><span class="t-meta text-fg-subtle">{M.failing.more} more failing</span></div>{/if}
					</Card>
				</section>
			{/if}

			{#if M.moving.total}
				<section data-r3-moving>
					<Card icon={ArrowRightOutline} title="Moving" padded={false}>
						{#snippet rollup()}<span class="t-meta tabular-nums text-fg-subtle">{M.moving.total} in flight</span>{/snippet}
						<div class="r3-cq"><ul class="r3-rows r3-rows--wide">{#each M.moving.shown as it (it.row.key)}<R3Row item={it} />{/each}</ul></div>
						{#if M.moving.more}<div class="r3-more"><span class="t-meta text-fg-subtle">{M.moving.more} more in flight</span><a href="/rollouts?opt=before#in-flight" class="nav-link t-meta">Show all</a></div>{/if}
					</Card>
				</section>
			{/if}

			{#if M.counts.parked || M.counts.rest}
				<section data-r3-settled>
					<Card icon={CheckCircleOutline} title="Settled" padded={false}>
						{#snippet rollup()}<span class="t-meta tabular-nums text-fg-subtle">{settledRollup}</span>{/snippet}
						{#if M.counts.parked}
							<div class="r3-g" data-group="On hold"><span>On hold</span><span class="r3-gn">{M.counts.parked}</span></div>
							<div class="r3-cq"><ul class="r3-rows r3-rows--wide">{#each M.parked.shown as it (it.row.key)}<R3Row item={it} dense />{/each}</ul></div>
							{#if M.parked.more}<div class="r3-more"><span class="t-meta text-fg-subtle">{M.parked.more} more on hold</span></div>{/if}
						{/if}
						{#if M.counts.rest}
							<div class="r3-g" class:r3-g--sep={M.counts.parked} data-group="At rest"><span>At rest</span><span class="r3-gn">{M.counts.rest}</span></div>
							<div class="r3-cq"><ul class="r3-rest">
								{#each M.rest.shown as a (a.key)}
									<li class="r3-rr tap-zone" data-r3-rest>
										<span class="r3-rg"><AppGlyph name={a.app} size={20} /></span>
										<a href={a.href} class="tap-link r3-ra">{a.app}</a>
										<span class="r3-rw">{a.where}</span>
										<span class="r3-rs">{a.sentence}</span>
										<span class="r3-age t-meta">{a.age}</span>
									</li>
								{/each}
							</ul></div>
							{#if M.rest.more}<div class="r3-more"><span class="t-meta text-fg-subtle">{M.rest.more} more apps at rest</span><a href="/apps" class="nav-link t-meta">All apps</a></div>{/if}
						{/if}
					</Card>
				</section>
			{/if}
		</div>
		<aside class="r3-side" aria-label="Recent deploys and cadence" data-r3-side>
			<section data-r3-recent><RecentLanded rest={M.places} /></section>
			<section data-r3-cadence-card><R3Cadence /></section>
		</aside>
	</div>
	{/if}
</div>

<style>
	.r3-split { display: flex; flex-direction: column; gap: 16px; min-width: 0; }
	.r3-main, .r3-side { display: flex; flex-direction: column; gap: 16px; min-width: 0; }
	@media (min-width: 1800px) {
		.r3-split { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 2fr); column-gap: 16px; align-items: start; }
	}
	.r3-cq { container-type: inline-size; }
	.r3-rows { display: grid; grid-template-columns: minmax(0, 1fr); list-style: none; margin: 0; padding: 0; }
	@container (min-width: 760px) {
		.r3-rows--wide { column-gap: 12px; grid-template-columns: [lead] 60px [tt] minmax(0, 1fr) [tr] max-content [sn] fit-content(15rem) [age] 3rem; }
	}
	.r3-g { display: flex; align-items: baseline; gap: 8px; padding: 14px 16px 6px; font-size: 12px; line-height: 16px; font-weight: 600; color: var(--k-fg-muted); }
	.r3-g--sep { border-top: 1px solid var(--k-line-subtle); margin-top: 8px; }
	.r3-gn { font-weight: 400; color: var(--k-fg-subtle); font-variant-numeric: tabular-nums; }
	.r3-more { display: flex; align-items: center; gap: 16px; padding: 8px 16px 12px; border-top: 1px solid var(--k-line-subtle); }
	.r3-rest { list-style: none; margin: 0; padding: 0; }
	.r3-rr { position: relative; display: grid; grid-template-columns: 20px minmax(0, 1fr) minmax(0, 18rem) 10rem 3rem; column-gap: 12px; align-items: center; min-height: 40px; padding: 4px 16px; border-top: 1px solid var(--k-line-subtle); }
	.r3-rest > .r3-rr:first-child { border-top: 0; }
	.r3-rr:hover { background: var(--k-hover); }
	.r3-ra { font-size: 14px; line-height: 20px; font-weight: 500; color: var(--k-fg); min-width: 0; overflow-wrap: anywhere; }
	.r3-rw, .r3-rs { font-size: 13px; line-height: 20px; color: var(--k-fg-muted); min-width: 0; }
	.r3-age { color: var(--k-fg-subtle); text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
	@container (max-width: 759px) {
		.r3-rr { grid-template-columns: 20px minmax(0, 1fr) auto; row-gap: 2px; padding: 8px 12px; }
		.r3-rg { grid-row: 1; }
		.r3-ra { grid-row: 1; }
		.r3-age { grid-row: 1; grid-column: 3; }
		.r3-rw { grid-column: 2 / -1; grid-row: 2; font-size: 12px; line-height: 16px; }
		.r3-rs { grid-column: 2 / -1; grid-row: 3; font-size: 12px; line-height: 16px; }
	}
	.r3-empty { display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 32px 16px; border: 1px solid var(--k-line); border-radius: 8px; text-align: center; }
	.r3-empty p { margin: 0; }
</style>
