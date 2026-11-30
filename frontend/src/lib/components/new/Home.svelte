<svelte:options runes={true} />

<script lang="ts">
	/**
	 * HOME (r39 build, 2026-11-08; ship-home / ship-rails 2026-11-30). Route "/". The operator's question: "does anything need me, what is moving elsewhere, and where are my changes".
	 * Three SECTIONS, each ONE column inside: "Attention" (a Card of ask ROWS, AttentionCard `row`, Approve the one blue) | "Fleet" (FleetCard: every failing / held / waiting /
	 * checking / deploying app that is not the viewer's, place chips + state word; "Failing elsewhere" is folded in) | "Your changes" (a Card of RepoCard `shell="item"` rows).
	 * They sit side by side as equal fluid columns (CSS below): Attention | Fleet from 1440 with Your changes full width below. No rail, no fixed track.
	 * Calm (nothing needs you) drops Attention and keeps Fleet | Your changes; it is never a hero.
	 * Composition lives in home-page.ts (tested).
	 */
	import { InboxOutline, CodeBranchOutline } from 'flowbite-svelte-icons';
	import { page } from '$app/state';
	import Card from '$lib/components/Card.svelte';
	import FleetCard from '$lib/components/FleetCard.svelte';
	import AttentionCard from '$lib/components/AttentionCard.svelte';
	import RepoList from '$lib/components/RepoList.svelte';
	import RepoCard from '$lib/components/RepoCard.svelte';
	import { hueInk } from '$lib/view-models/state-tone';
	import { approvalTarget, truthAttrs } from './data';
	import { homePage } from './home-page';
	import type { PageProps } from './pages';
	import SkeletonBar from '$lib/components/skeleton/SkeletonBar.svelte';
	import { githubAbsence } from './data';
	import ConnectGithubAction from '$lib/components/ConnectGithubAction.svelte';

	let { state: hs }: PageProps = $props();
	const ab = $derived(githubAbsence());
	const P = $derived(homePage(hs));
	/** r5-home (2026-11-30): three big-screen OPTIONS for Luka to compare as stills, behind ?opt=1|2|3; no ?opt keeps today's layout (not picked).
	 *   1  "Stack and grid": full-width sections top to bottom; Attention and Fleet lay their items in even grids that add columns as the screen grows
	 *   2  "Asks over a ledger": the asks as cards in a row, then the Fleet as ONE wide list whose rows gain columns (change, since)
	 *   3  "You | Elsewhere": two equal fluid columns, the viewer's own (Attention, Your changes) beside everyone else's (Fleet) */
	const opt = $derived(((o) => (o === '1' || o === '2' || o === '3' ? o : null))(page.url.searchParams.get('opt')));
</script>


{#snippet asksRollup()}<span class="t-meta flex flex-wrap items-center gap-x-1.5 tabular-nums text-fg-subtle" data-rollup>{#each P.asksRollup as part, i (i)}{#if i}<span class="text-fg-disabled" aria-hidden="true">·</span>{/if}{#if typeof part === 'string'}<span>{part}</span>{:else}<span class="font-medium {hueInk(part.ink)}">{part.text}</span>{/if}{/each}</span>{/snippet}

{#snippet ask(a: (typeof P.asks)[number], form: 'row' | 'card')}
	{@const act = a.failed ? null : a.href}
	<li class={form === 'card' ? 'flex min-w-0' : 'contents'} data-truth-kind="attention" data-truth-app={a.app} data-truth-href={a.href} data-truth-group={a.failed ? 'failed' : 'approval'} {...truthAttrs(a.row)}>
		<AttentionCard row={form === 'row'} class={form === 'card' ? 'w-full' : ''} model={a.model} href={a.href} id={a.id} rollbackHref={a.rollbackHref ?? undefined} retryHref={a.href} openHref={a.href}
			approve={a.failed ? null : approvalTarget(a.row, hs)} approveFallbackHref={act ?? undefined} />
	</li>
{/snippet}

{#snippet attention(grid: boolean)}
	<section id="attention" data-section="attention" class="min-w-0">
		<Card icon={InboxOutline} title="Attention" padded={false} rollup={asksRollup}>
			{#if grid}
				<!-- opt 1: data-layout="grid": each ask is its own object (its own actions); auto-fit, so one ask spans the strip and three share it -->
				<div class="hm-cells-wrap"><ul class="hm-asks m-0 list-none p-0" data-attention-band data-count={P.asks.length} data-layout="grid">
					{#each P.asks as a (a.key)}{@render ask(a, 'row')}{/each}
				</ul></div>
			{:else}
				<ul class="m-0 list-none divide-y divide-line-subtle p-0" data-attention-band data-count={P.asks.length}>
					{#each P.asks as a (a.key)}{@render ask(a, 'row')}{/each}
				</ul>
			{/if}
		</Card>
	</section>
{/snippet}

{#snippet mine(grid: boolean)}
	<section id="your-changes" data-section="mine" class="hm-mine min-w-0">
		<Card icon={CodeBranchOutline} title="Your changes" padded={false}>
			{#snippet rollup()}{#if P.landedToday}<a href={P.landedToday.href} class="hit-32 t-meta relative z-[1] tabular-nums text-fg-subtle hover:text-fg hover:underline" title={P.landedToday.title} data-landed-today>{P.landedToday.count} landed today ›</a>{/if}{/snippet}
			{#if P.repos.length}
				{#if grid}
					<!-- opt 1: data-layout="grid": one cell per repo, each its own object -->
					<div class="hm-cells-wrap"><ul class="hm-repos m-0 list-none p-0" data-layout="grid">
						{#each P.repos as r (r.repo)}<RepoCard model={r.card} href={r.href} shell="item" class="hm-cell" />{/each}
					</ul></div>
				{:else}
					<RepoList>
						{#each P.repos as r (r.repo)}<RepoCard model={r.card} href={r.href} shell="item" />{/each}
					</RepoList>
				{/if}
			{:else}
				<div class="empty" data-list-empty data-github-absence={ab?.kind}>
					<CodeBranchOutline class="h-5 w-5 text-fg-disabled" aria-hidden="true" />
					{#if ab?.kind === 'loading'}
						<SkeletonBar width="w-40" height="h-4" /><SkeletonBar width="w-64" height="h-3.5" />
					{:else if ab}
						<p class="t-ui text-fg">{ab.title}</p>
						<p class="t-meta text-fg-subtle">{ab.sentence}</p>
						{#if ab.connect}<ConnectGithubAction class="mt-3" />{/if}
					{:else}
						<p class="t-ui text-fg">Nothing of yours in flight</p>
						<p class="t-meta text-fg-subtle">Your changes show up here once released, until they reach prod.</p>
					{/if}
				</div>
			{/if}
		</Card>
	</section>
{/snippet}

<div class="w-full px-4 py-6 max-sm:pt-4 sm:px-6" data-page="home" data-truth-page="home" data-home-opt={opt ?? undefined}>
	<h1 class="sr-only">Home</h1>
	{#if opt === '1'}
		<div class="hm1 min-w-0" data-home-page data-calm={P.calm ? '' : undefined}>
			{#if P.asks.length}{@render attention(true)}{/if}
			<section id="fleet" data-section="fleet" class="min-w-0"><FleetCard trouble={P.fleet.trouble} layout="grid" waves /></section>
			{@render mine(true)}
		</div>
	{:else if opt === '2'}
		<div class="hm1 min-w-0" data-home-page data-calm={P.calm ? '' : undefined}>
			{#if P.asks.length}
				<!-- opt 2: the asks as cards in a row, each its own bordered object with its own actions (data-layout="grid"); the section head
				     carries the Card header's icon · title …… rollup at the same 47px so the page reads as one grammar -->
				<section id="attention" data-section="attention" class="min-w-0">
					<header class="hm-head flex min-h-[47px] items-center gap-2">
						<InboxOutline class="h-4 w-4 shrink-0 text-fg-muted" aria-hidden="true" />
						<h2 class="t-card-title m-0 text-fg">Attention</h2>
						<span class="ml-auto">{@render asksRollup()}</span>
					</header>
					<ul class="hm-askcards m-0 list-none p-0" data-attention-band data-count={P.asks.length} data-layout="grid">
						{#each P.asks as a (a.key)}{@render ask(a, 'card')}{/each}
					</ul>
				</section>
			{/if}
			<section id="fleet" data-section="fleet" class="min-w-0"><FleetCard trouble={P.fleet.trouble} layout="wide" waves /></section>
			{@render mine(false)}
		</div>
	{:else if opt === '3'}
		<div class="hm3 min-w-0" data-home-page data-layout="sections" data-calm={P.calm ? '' : undefined}>
			<div class="hm3-col min-w-0" data-home-col="you">
				{#if P.asks.length}{@render attention(false)}{/if}
				{@render mine(false)}
			</div>
			<div class="hm3-col min-w-0" data-home-col="elsewhere">
				<section id="fleet" data-section="fleet" class="min-w-0"><FleetCard trouble={P.fleet.trouble} waves /></section>
			</div>
		</div>
	{:else}
	<div class="hm min-w-0" data-home-page data-layout="sections" data-calm={P.calm ? '' : undefined}>
		{#if P.asks.length}{@render attention(false)}{/if}
		<section id="fleet" data-section="fleet" class="min-w-0"><FleetCard trouble={P.fleet.trouble} /></section>
		{@render mine(false)}
	</div>
	{/if}
</div>

<style>
	/* Home's SECTIONS sit side by side as equal, fluid columns (Luka 2026-11-30: "home page doesn't do any multi-column layout for big screen"): from 1440 Attention | Fleet at
	   1:1 with Your changes full width below at every larger width (its repo rows hold a strip + rollup and do not fit a third of 2560). Each section is ONE column inside (no list is split). On a phone they stack in priority order
	   (DOM order): Attention, Fleet, Your changes. Calm (no Attention): Fleet | Your changes. Equal `fr` tracks only: nothing fixed. */
	.hm { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; align-items: start; }
	@media (min-width: 1440px) {
		.hm { grid-template-columns: repeat(2, minmax(0, 1fr)); }
		.hm:not([data-calm]) .hm-mine { grid-column: 1 / -1; }
	}
	section { scroll-margin-top: 16px; }
	/* r5-home options (?opt=1|2|3) */
	.hm1 { display: flex; flex-direction: column; gap: 16px; }
	.hm3 { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; align-items: start; }
	.hm3-col { display: flex; flex-direction: column; gap: 16px; }
	@media (min-width: 1440px) { .hm3 { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
	/* opt 1: even cells split by hairlines inside the Card (no box in a box); the wrapper clips the outer hairlines into the Card's border */
	.hm-cells-wrap { overflow: hidden; }
	.hm-asks, .hm-repos { display: grid; margin: 0 -1px -1px 0; }
	.hm-asks { grid-template-columns: repeat(auto-fit, minmax(min(100%, 40rem), 1fr)); }
	.hm-repos { grid-template-columns: repeat(auto-fill, minmax(min(100%, 30rem), 1fr)); }
	.hm-asks > :global(li > *), .hm-repos > :global(li) { box-shadow: inset -1px 0 0 var(--k-line-subtle), inset 0 -1px 0 var(--k-line-subtle); }
	/* opt 2: ask cards in a row that adds columns as the screen grows; a lone ask keeps a card's width, never a full-width slab */
	.hm-askcards { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 28rem), 1fr)); gap: 16px; }
	.hm-head { padding: 0 4px; }
	.empty { display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 32px 16px; text-align: center; }
	.empty p { margin: 0; }
</style>
