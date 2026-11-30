<svelte:options runes={true} />

<script lang="ts">
	import { TONE } from '$lib/view-models/state-tone';
	/**
	 * THE FLEET CARD (r39 kit parts/repocard.js `fleetCard`), a SECTION of Home beside Attention (ship-rails 2026-11-30: fluid columns, no rail). "Is anything wrong or moving elsewhere." It carries
	 * every row the rail's Fleet card did (failing, held, waiting, checking, deploying: mark · app · place chips …… state word) and the "Failing elsewhere" rows folded into it (a failing app keeps its failing check as a second line); Recent deploys live on /activity.
	 * Role: the fleet-context card. WHY NOTHING EXISTING FITS: HomeRail/FleetRow draw every app as a lane (a spreadsheet of cells beside an Attention
	 * band that already carries the asks); this card names only the trouble that is NOT the viewer's (failing / held rollouts), one row per app +
	 * state, then the last deploys, so the reader sees the fleet without a second copy of their own work. PROPORTIONS: the Card shell with its 47px
	 * header and the 40px quiet row of the list cards (Rollouts' At rest, Environments' Recent deploys). Marks are StatusMark (failed / held), a
	 * quiet 6px dot for a clean deploy, the tier chip family for the place. The whole row is one link (`.tap-zone` + `.tap-link`).
	 * The model is home-page.ts `fleet` (unit-tested); nothing is decided here.
	 */
	import { GridOutline, CheckOutline } from 'flowbite-svelte-icons';
	import Card from '$lib/components/Card.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import StatusMark from '$lib/components/StatusMark.svelte';
	import { envTheme } from '$lib/components/new/rollout-view';
	import type { FleetTrouble } from '$lib/components/new/home-page';

	import { ago } from '$lib/components/new/data';
	import { balancedColumns } from '$lib/view-models/balanced-columns';
	/**
	 * r5-home (2026-11-30, Luka: "that two column split on big screen just looks awkward"): three Home options draw the SAME rows three ways
	 * (`layout`), the default stays today's list.
	 *   list  today's rows (mark · app · place chips …… state word, the failing check under)
	 *   grid  ?opt=1: one cell per app in an even grid of hairline-split cells that adds columns as the screen grows (Vercel's project grid,
	 *         Railway's service cards): each app is its own object, read in severity order left to right, never one list cut into columns
	 *   wide  ?opt=2: ONE list whose rows gain columns on a wide screen (Linear's list properties): place + wave | the change it moves or
	 *         the failing check | since | state word, each on one shared track (subgrid) so every column starts at one x
	 * `waves`: a row that is one place in a multi-wave tier reads "[PROD] wave N of M · <state>" (Luka, r2 2026-11-29).
	 */
	let { trouble, layout = 'list', waves = false, count = false }: { trouble: FleetTrouble[]; layout?: 'list' | 'grid' | 'wide'; waves?: boolean; /** r5-home options: the header rollup leads with "N failing" (the phone sees it above the fold) */ count?: boolean } = $props();
	const failingN = $derived(trouble.filter((t) => t.mark === 'failed' && !t.recovered).length);
	/* grid: as many columns as fit a 20rem cell, evened out so no row is left mostly empty (balanced-columns.ts) */
	let gw = $state(0);
	const cols = $derived(balancedColumns(trouble.length, gw, 320));
	const waveOf = (t: FleetTrouble) => (waves ? t.wave ?? null : null);
	const inkOf = (t: FleetTrouble) => (t.mark === 'failed' && !t.recovered ? TONE.failed.ink : 'text-fg-muted');
	const live = $derived(trouble.filter((t) => t.mark !== 'deploying' && t.mark !== 'checking').length);
	const label = (tier: string, place: string) => (!place ? tier : /^(\d+ of )?\d+ regions?$/.test(place) ? place.replace(/ (regions?)$/, ` ${tier} $1`) : `${tier}-${place}`);
</script>

{#snippet markOf(t: FleetTrouble)}<span class="inline-grid h-4 w-4 shrink-0 place-items-center">{#if t.mark === 'held'}<!-- the /rollouts held mark (held ink on the held tint), for Held and Paused alike: not a second, neutral pause --><StatusMark state="held" label={t.word} />{:else}<StatusMark state={t.mark} tone="neutral" recovered={t.mark === 'failed' && t.recovered} />{/if}</span>{/snippet}
{#snippet chipsOf(t: FleetTrouble)}<span class="flex shrink-0 flex-wrap items-center gap-1">{#if waveOf(t)}<Chip role="env" theme={envTheme(t.places[0].tier)} label={t.places[0].tier} wide />{:else}{#each t.places as p, pi (p.tier + p.place + '#' + pi)}<Chip role="env" theme={envTheme(p.tier)} label={label(p.tier, p.place)} wide />{/each}{/if}</span>{/snippet}
{#snippet wordOf(t: FleetTrouble)}{@const w = waveOf(t)}<span class="t-meta shrink-0 whitespace-nowrap tabular-nums {inkOf(t)}" data-fleet-word>{#if w}<span class="text-fg-muted" data-fleet-wave>wave {w.n} of {w.m}</span><span class="px-1 text-fg-disabled" aria-hidden="true">·</span>{/if}{t.word}</span>{/snippet}

<Card icon={GridOutline} title="Fleet" padded={false} class="fleet-card">
	{#snippet rollup()}<span class="t-meta flex items-center gap-x-1.5 tabular-nums">{#if count && failingN}<span class="font-medium {TONE.failed.ink}" data-fleet-failing>{failingN} failing</span><span class="text-fg-disabled" aria-hidden="true">·</span>{/if}<a href="/apps" class="relative z-[1] text-fg-subtle hover:text-fg hover:underline">all apps</a></span>{/snippet}
	<div data-fleet data-fleet-layout={layout}>
		{#if !live}
			<p class="t-body m-0 flex min-h-10 items-center gap-2 px-4 text-fg-muted" data-fleet-calm><span class="inline-grid h-4 w-4 shrink-0 place-items-center"><CheckOutline class="h-4 w-4 text-success" aria-hidden="true" /></span>All healthy elsewhere</p>
		{/if}
		{#if trouble.length && layout === 'grid'}
			<!-- data-layout="grid": an even grid of independent app cells (each its own object, its own link), not one list split into columns -->
			<div class="fg-wrap" bind:clientWidth={gw}><ul class="fg m-0 list-none p-0" style:grid-template-columns={gw ? `repeat(${cols}, minmax(0, 1fr))` : undefined} data-fleet-trouble data-layout="grid" data-cols={gw ? cols : undefined}>
				{#each trouble as t (t.key)}
					<li class="fg-cell tap-zone relative flex min-w-0 flex-col gap-1 px-4 py-3 hover:bg-hover" data-fleet-row="trouble" data-truth-app={t.app}>
						<div class="flex min-w-0 items-start gap-2">
							<span class="mt-0.5 shrink-0">{@render markOf(t)}</span>
							<div class="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
								<a href={t.href} class="tap-link t-body min-w-0 font-medium text-fg [overflow-wrap:anywhere]">{t.app}</a>
								{@render chipsOf(t)}
								<span class="ml-auto">{@render wordOf(t)}</span>
							</div>
						</div>
						{#if t.reason}<span class="t-meta pl-6 text-fg-muted [overflow-wrap:anywhere]" data-fleet-reason>{t.reason}</span>
						{:else if t.change}<span class="t-meta pl-6 text-fg-subtle [overflow-wrap:anywhere]" data-fleet-change>{#if t.change.ref}<span class="mr-1 font-mono text-fg-muted">{t.change.ref}</span>{/if}{t.change.title}</span>{/if}
					</li>
				{/each}
			</ul></div>
		{:else if trouble.length && layout === 'wide'}
			<ul class="fw m-0 list-none p-0" data-fleet-trouble>
				{#each trouble as t (t.key)}
					<li class="fw-row tap-zone relative min-w-0 px-4 py-2 hover:bg-hover" data-fleet-row="trouble" data-truth-app={t.app}>
						{@render markOf(t)}
						<a href={t.href} class="fw-app tap-link t-body min-w-0 truncate text-fg">{t.app}</a>
						<span class="fw-place min-w-0">{@render chipsOf(t)}</span>
						<span class="fw-what t-meta min-w-0 {t.reason ? 'text-fg-muted' : 'text-fg-subtle'}">
							{#if t.reason}<span class="[overflow-wrap:anywhere]" data-fleet-reason>{t.reason}</span>
							{:else if t.change}<span class="block [overflow-wrap:anywhere]" data-fleet-change>{#if t.change.ref}<span class="mr-1 font-mono text-fg-muted">{t.change.ref}</span>{/if}{t.change.title}{#if t.change.person}<span class="px-1 text-fg-disabled" aria-hidden="true">·</span>{t.change.person}{/if}</span>{/if}
						</span>
						<span class="fw-since t-meta whitespace-nowrap tabular-nums text-fg-subtle">{t.since ? `for ${ago(t.since)}` : ''}</span>
						<span class="fw-word">{@render wordOf(t)}</span>
					</li>
				{/each}
			</ul>
		{:else if trouble.length}
			<ul class="m-0 list-none p-0" data-fleet-trouble>
				{#each trouble as t (t.key)}
					<li class="fl tap-zone relative flex min-h-10 min-w-0 items-center gap-2 px-4 py-1 hover:bg-hover" data-fleet-row="trouble" data-truth-app={t.app}>
						{@render markOf(t)}
						<div class="flex min-w-0 flex-1 flex-wrap items-center gap-x-2">
							<a href={t.href} class="tap-link t-body min-w-0 max-w-full shrink-0 truncate text-fg">{t.app}</a>
							{@render chipsOf(t)}
							<span class="ml-auto">{@render wordOf(t)}</span>
							{#if t.reason}<span class="t-meta basis-full text-fg-muted [overflow-wrap:anywhere]" data-fleet-reason>{t.reason}</span>{/if}
						</div>
					</li>
				{/each}
			</ul>
		{/if}
	</div>
</Card>

<style>
	/* grid (?opt=1): even cells split by hairlines (no box in a box); the wrapper clips the outer hairlines into the Card's border */
	.fg-wrap { overflow: hidden; }
	.fg { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 20rem), 1fr)); margin: 0 -1px -1px 0; }
	.fg-cell { box-shadow: inset -1px 0 0 var(--k-line-subtle), inset 0 -1px 0 var(--k-line-subtle); }
	/* wide (?opt=2|3): ONE list; on a card 60rem+ wide every row shares the list's column tracks (subgrid), so place, detail, since and word each
	   start at one x, the detail sized to its longest line and "for 17m · state" right after it (design review r5: never a canyon between a fact
	   and its age); a narrower card (a phone, opt 3's half column at 1440) keeps the wrapped list row */
	[data-fleet-layout='wide'] { container-type: inline-size; }
	.fw-row { display: flex; flex-wrap: wrap; align-items: center; column-gap: 8px; row-gap: 2px; min-height: 40px; }
	.fw-row .fw-what { flex-basis: 100%; padding-left: 24px; order: 2; }
	.fw-row .fw-what:empty { display: none; }
	/* a narrow card keeps the row to its answer: the failing check stays, the change in flight is a wide card's extra column */
	.fw-row .fw-what:has([data-fleet-change]) { display: none; }
	.fw-row .fw-since { display: none; }
	.fw-row .fw-word { margin-left: auto; order: 1; }
	@container (min-width: 60rem) {
		/* a zero track at each end carries the row's 16px inset through the column gap (padding on a subgrid row would push its edge items into their neighbours) */
		.fw { display: grid; grid-template-columns: 0 16px minmax(9rem, max-content) minmax(8rem, max-content) minmax(0, max-content) max-content max-content minmax(0, 1fr) 0; column-gap: 16px; }
		.fw-row { grid-column: 1 / -1; display: grid; grid-template-columns: subgrid; align-items: center; padding-inline: 0; }
		.fw-row > :global(:first-child) { grid-column: 2; }
		.fw-row .fw-what { flex-basis: auto; padding-left: 0; order: 0; max-width: 44rem; }
		.fw-row .fw-what:empty, .fw-row .fw-what:has([data-fleet-change]) { display: block; }
		.fw-row .fw-since { display: block; }
		.fw-row .fw-word { margin-left: 0; order: 0; }
	}
</style>
