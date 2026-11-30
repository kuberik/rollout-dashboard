<svelte:options runes={true} />

<script lang="ts">
	/**
	 * HOME (r39 build, 2026-11-08; ship-home / ship-rails 2026-11-30). Route "/". The operator's question: "does anything need me, what is moving elsewhere, and where are my changes".
	 * Three SECTIONS, each ONE column inside: "Attention" (a Card of ask ROWS, AttentionCard `row`, Approve the one blue) | "Fleet" (FleetCard: every failing / held / waiting /
	 * checking / deploying app that is not the viewer's, place chips + state word; "Failing elsewhere" is folded in) | "Your changes" (a Card of RepoCard `shell="item"` rows).
	 * They sit side by side as equal fluid columns (see <style>): Attention | Fleet from 1440 with Your changes full width below. No rail, no fixed track.
	 * Calm (nothing needs you) drops Attention and keeps Fleet | Your changes; it is never a hero.
	 * Composition lives in home-page.ts (tested).
	 */
	import { InboxOutline, CodeBranchOutline } from 'flowbite-svelte-icons';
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
</script>


<div class="w-full px-4 py-6 max-sm:pt-4 sm:px-6" data-page="home" data-truth-page="home">
	<h1 class="sr-only">Home</h1>
	<div class="hm min-w-0" data-home-page data-layout="sections" data-calm={P.calm ? '' : undefined}>
		{#if P.asks.length}
			<section id="attention" data-section="attention" class="min-w-0">
				<Card icon={InboxOutline} title="Attention" padded={false}>
					{#snippet rollup()}<span class="t-meta flex flex-wrap items-center gap-x-1.5 tabular-nums text-fg-subtle" data-rollup>{#each P.asksRollup as part, i (i)}{#if i}<span class="text-fg-disabled" aria-hidden="true">·</span>{/if}{#if typeof part === 'string'}<span>{part}</span>{:else}<span class="font-medium {hueInk(part.ink)}">{part.text}</span>{/if}{/each}</span>{/snippet}
					<ul class="m-0 list-none divide-y divide-line-subtle p-0" data-attention-band data-count={P.asks.length}>
						{#each P.asks as a (a.key)}
							{@const act = a.failed ? null : a.href}
							<li class="contents" data-truth-kind="attention" data-truth-app={a.app} data-truth-href={a.href} data-truth-group={a.failed ? 'failed' : 'approval'} {...truthAttrs(a.row)}>
								<AttentionCard row model={a.model} href={a.href} id={a.id} rollbackHref={a.rollbackHref ?? undefined} retryHref={a.href} openHref={a.href}
									approve={a.failed ? null : approvalTarget(a.row, hs)} approveFallbackHref={act ?? undefined} />
							</li>
						{/each}
					</ul>
				</Card>
			</section>
		{/if}

		<section id="fleet" data-section="fleet" class="min-w-0"><FleetCard trouble={P.fleet.trouble} /></section>

		<section id="your-changes" data-section="mine" class="hm-mine min-w-0">
			<Card icon={CodeBranchOutline} title="Your changes" padded={false}>
				{#snippet rollup()}{#if P.landedToday}<a href={P.landedToday.href} class="hit-32 t-meta relative z-[1] tabular-nums text-fg-subtle hover:text-fg hover:underline" title={P.landedToday.title} data-landed-today>{P.landedToday.count} landed today ›</a>{/if}{/snippet}
				{#if P.repos.length}
					<RepoList>
						{#each P.repos as r (r.repo)}<RepoCard model={r.card} href={r.href} shell="item" />{/each}
					</RepoList>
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

	</div>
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
	.empty { display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 32px 16px; text-align: center; }
	.empty p { margin: 0; }
</style>
