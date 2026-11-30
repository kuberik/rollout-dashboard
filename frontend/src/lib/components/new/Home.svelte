<svelte:options runes={true} />

<script lang="ts">
	/**
	 * HOME (r39 build, 2026-11-08; ship-home 2026-11-30: one focal column, the film's card grammar). Route "/".
	 * The operator's question: "does anything need me, and where are my changes". Owner 2026-11-30: no right rail ("rails are distraction").
	 * ONE column, full width: the fleet's failing apps (not the viewer's) as the page's one Banner (headline + app chips, the checks behind
	 * Details) -> "Attention", a titled Card of ask ROWS (AttentionCard `row`: mark · change title · app / person / tier / word · the fact,
	 * Approve the one blue) -> "Your changes", a titled Card of repo rows (RepoCard `shell="item"`: name on a fixed track, the env strip,
	 * the rollup at the end). The rail's held / moving rows live on /rollouts and its Recent deploys on /activity; both dropped here.
	 * Calm (nothing needs you) drops the Attention card and keeps the rest; it is never a hero.
	 * Composition lives in home-page.ts (tested).
	 */
	import { InboxOutline, CodeBranchOutline } from 'flowbite-svelte-icons';
	import Card from '$lib/components/Card.svelte';
	import Banner from '$lib/components/Banner.svelte';
	import AppGlyph from '$lib/components/AppGlyph.svelte';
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
	const B = $derived(P.banner);
	const appsWord = (n: number) => `${n} app${n === 1 ? '' : 's'}`;
</script>


<div class="w-full px-4 py-6 max-sm:pt-4 sm:px-6" data-page="home" data-truth-page="home">
	<h1 class="sr-only">Home</h1>
	<div class="hm flex min-w-0 flex-col gap-4" data-home-page data-calm={P.calm ? '' : undefined}>
		{#if B}
			<Banner class="" severity={B.live ? 'critical' : 'warning'} title={B.live ? `${appsWord(B.live)} failing` : `${appsWord(B.apps.length)} failed`} line={B.live ? undefined : 'Checks OK again'}
				rows={B.apps.map((a) => ({ key: a.app, name: a.app, href: a.href, tag: a.recovered ? 'Failed' : 'Failing', tone: a.recovered ? 'muted' : 'danger', text: [a.tier, a.reason].filter(Boolean).join(' · ') }))}
				secondary={{ label: 'Open rollouts', href: '/rollouts', key: 'open-rollouts' }}>
				{#snippet shape()}
					{#each B.apps as a (a.app)}<a href={a.href} class="hm-app t-ui-sm relative inline-flex items-center gap-1.5 text-fg hover:underline" data-banner-app={a.app}><AppGlyph name={a.app} size={16} class="shrink-0" />{a.app}</a>{/each}
				{/snippet}
			</Banner>
		{/if}

		{#if P.asks.length}
			<section id="attention" data-section="attention">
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

		<section id="your-changes" data-section="mine">
			<Card icon={CodeBranchOutline} title="Your changes" padded={false}>
				{#snippet rollup()}{#if P.landedToday}<a href={P.landedToday.href} class="t-meta relative z-[1] tabular-nums text-fg-subtle hover:text-fg hover:underline" title={P.landedToday.title} data-landed-today>{P.landedToday.count} landed today ›</a>{/if}{/snippet}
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
	section { scroll-margin-top: 16px; }
	.hm-app:not(:last-child) { margin-right: 12px; }
	.empty { display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 32px 16px; text-align: center; }
	.empty p { margin: 0; }
</style>
