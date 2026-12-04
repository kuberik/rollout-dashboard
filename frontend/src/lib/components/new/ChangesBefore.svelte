<svelte:options runes={true} />

<script lang="ts">
	/**
	 * CHANGES (r39 build, 2026-11-08; mock .work/home-r34/direction/r39/changes.html, FINAL.md "Changes", LANGUAGE.md §1/§3/§4/§7).
	 * The operator's question: "which of my changes is failing or waiting on ME, where is each one on its way, and what landed".
	 * ONE page template, the same as Rollouts: the failure banner (the page's one StatementBanner, with the change line) -> Attention (title-led
	 * cards: change title focal, the change's own env row with beads) -> "Your changes" (an EVEN grid of RepoCards, then the At rest card of
	 * repos with nothing in flight) -> "Team" (the others' repos, the same cards one step quieter). No page title, no rail: the old Crossing,
	 * Needs you / On its way / Waiting / Landed groups, Team rail and Last 24 h retired with the old page (their facts live in the beads,
	 * the Attention cards and the repo cards; Last 24 h on Home / Environments).
	 * References: StatementBanner via FailureBanner (change line), SectionHeader(icon, rollup), AttentionBand/Card, RepoGrid/RepoCard/RepoCells, StrandRow(dense) for At rest, Card.
	 * All composition lives in changes-page.ts (unit-tested); this file draws. Anchor ids: #attention, #your-changes, #at-rest, #team.
	 */
	import { InboxOutline, CodeBranchOutline, GridOutline, ChevronDownOutline, ChevronUpOutline } from 'flowbite-svelte-icons';
	import { pageTitle } from '$lib/page-title';
	import FailureBanner from './FailureBanner.svelte';
	import SectionHeader from '$lib/components/SectionHeader.svelte';
	import AttentionBand from '$lib/components/AttentionBand.svelte';
	import AttentionCard from '$lib/components/AttentionCard.svelte';
	import RepoGrid from '$lib/components/RepoGrid.svelte';
	import RepoCard from '$lib/components/RepoCard.svelte';
	import EnvTagStrip, { tagsOfCells } from './EnvTagStrip.svelte';
	import ChangesPlumb from './ChangesPlumbBefore.svelte';
	import ChangesWhy from './ChangesWhy.svelte';
	import ChangesTeamList from './ChangesTeamList.svelte';
	import ChangesTeamRows from './ChangesTeamRows.svelte';
	import { approvalTarget, truthAttrs } from './data';
	import { changesPage } from './changes-page';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import type { PageProps } from './pages';
	import SkeletonBar from '$lib/components/skeleton/SkeletonBar.svelte';
	import { githubAbsence } from './data';
	import ConnectGithubAction from '$lib/components/ConnectGithubAction.svelte';

	let { state: hs }: PageProps = $props();
	const ab = $derived(githubAbsence());

	/* the old Others view is the Team section now: a shared ?view=others link lands on it */
	$effect(() => {
		if (page.url.searchParams.get('view') === 'others') {
			const u = new URL(page.url);
			u.searchParams.delete('view');
			goto(u.pathname + u.search + '#team', { replaceState: true, noScroll: false });
		}
	});

	const P = $derived(changesPage(hs));
	/* changes-list-why (2026-12-03): the page rebuilt from its "why visit" note (CHANGES-WHY.md) behind ?opt=why. It folds Attention into
	   the rows (each stopped change names its cause) and Team into one digest card; the default stays as is until Luka OKs it.
	   Removal behind the opt: the Attention cards and the Team repo-card grid (needs Luka's OK). */
	const why = $derived(page.url.searchParams.get('opt') === 'why');
	const b = $derived(P.banner);
	/* Luka 2026-12-04: ?opt=before is the base; the old repo cards of other people's changes are replaced by one of three options (no cards,
	   and no "Team" / "Others" wording anywhere, Luka 13:22):
	   all     = ONE "Changes" list of everyone's changes (Your changes merged in), every row with its author, quick filters (Mine = author:me) beside the bar;
	   by-app  = Your changes as is, then compact one-line app rows with the env pill strip (Apps f3 row style);
	   merged  = one list for everyone, the viewer's own changes pinned first and marked with the avatar; no Your changes section.
	   Old ids stay as aliases (team-list/scope -> all, team-rows/apps -> by-app, team-people/people -> all: the people strip was dropped). */
	const OPT_ALIAS: Record<string, 'all' | 'by-app' | 'merged'> = { all: 'all', 'by-app': 'by-app', merged: 'merged', 'team-list': 'all', scope: 'all', 'team-people': 'all', people: 'all', 'team-rows': 'by-app', apps: 'by-app' };
	const teamOpt = $derived(OPT_ALIAS[page.url.searchParams.get('opt') ?? ''] ?? null);
	/* AD opts r2 #1: Attention is one row of cards plus a fold, so the list is on the first screen at any volume (stress: 6 asks filled 900px);
	   the rollup counts the cards it heads (it said "3 to approve" over 6 cards) */
	const ATT_CAP = 2;
	let attOpen = $state(false);
	const attShown = $derived(attOpen ? P.attention : P.attention.slice(0, ATT_CAP));
	const attRollup = $derived(((f, a) => [...(f ? [{ text: `${f} failing`, ink: 'danger' as const }] : []), ...(a ? [`${a} to approve`] : [])])(P.attention.filter((a) => a.model.state === 'failed').length, P.attention.filter((a) => a.model.state !== 'failed').length));
</script>

<svelte:head><title>{pageTitle('Changes')}</title></svelte:head>

<div class="w-full px-4 py-6 sm:px-6" data-page="changes" data-truth-page="changes">
	<h1 class="sr-only">Changes</h1>
	<div class="flex min-w-0 flex-col gap-8" data-changes-page>
		{#if b}
			<div class="contents" data-truth-kind="banner" data-truth-app={b.p.ride.app} data-truth-href={b.openHref} data-truth-group="failed" {...b.p.ride.row ? truthAttrs(b.p.ride.row) : {}}>
				<FailureBanner {b} />
			</div>
		{/if}

		{#if P.attention.length && !why}
			<section id="attention" data-section="attention">
				<SectionHeader film title="Attention" icon={InboxOutline} rollup={teamOpt ? attRollup : P.attentionRollup} />
				<AttentionBand count={P.attention.length} cols={2}>
					{#each teamOpt ? attShown : P.attention as a (a.key)}
						{@const row = a.p.ride.row}
						<div class="contents" data-truth-kind="attention" data-truth-app={a.id.name} data-truth-href={a.href} data-truth-group={a.model.state === 'failed' ? 'failed' : 'approval'} {...row ? truthAttrs(row) : {}}>
							<AttentionCard model={a.model} href={a.href} id={a.id} rollbackHref={a.rollbackHref ?? undefined} retryHref={a.retryHref} openHref={a.openHref} openLabel="Open change"
								approve={a.yours && row ? approvalTarget(row, hs) : null} approveFallbackHref={a.yours ? a.openHref : undefined}>
								{#snippet drawing()}<EnvTagStrip tags={tagsOfCells(a.card.cells)} />{/snippet}
							</AttentionCard>
						</div>
					{/each}
				</AttentionBand>
				{#if teamOpt && P.attention.length > ATT_CAP}
					<button type="button" class="att-fold tap-link fold-ring" aria-expanded={attOpen} onclick={() => (attOpen = !attOpen)} data-attention-fold>{#if attOpen}Show less<ChevronUpOutline class="h-3.5 w-3.5" aria-hidden="true" />{:else}{P.attention.length - ATT_CAP} more to look at<ChevronDownOutline class="h-3.5 w-3.5" aria-hidden="true" />{/if}</button>
				{/if}
			</section>
		{/if}

		{#if teamOpt === 'merged'}
			<ChangesTeamList state={hs} merged />
		{:else if teamOpt === 'all'}
			<ChangesTeamList state={hs} />
		{:else}
		<section id="your-changes" data-section="mine">
			{#if !why}<SectionHeader film title="Your changes" icon={CodeBranchOutline} rollup={P.mineRollup} />{/if}
			{#if why}
				<ChangesWhy state={hs} />
			{:else if P.mine.length || P.rest.length}
				<div class="flex min-w-0 flex-col gap-3">
					<ChangesPlumb state={hs} />
				</div>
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
						<p class="t-ui text-fg">No changes of yours yet</p>
						<p class="t-meta text-fg-subtle">Your changes show up here once released, until they reach prod.</p>
					{/if}
				</div>
			{/if}
		</section>

		{/if}

		{#if teamOpt === 'by-app'}
			<ChangesTeamRows state={hs} />
		{:else if P.team.length && !why && !teamOpt}
			<section id="team" data-section="team">
				<SectionHeader film title="Repositories" icon={GridOutline} rollup={P.teamRollup.filter((x) => !/\b(person|people)\b/.test(typeof x === "string" ? x : x.text))} />
				<RepoGrid team>
					{#each P.team as r (r.repo)}<RepoCard model={r.card} href={r.href} team />{/each}
				</RepoGrid>
			</section>
		{/if}
	</div>
</div>

<style>
	section { scroll-margin-top: 16px; }
	.empty { display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 32px 16px; text-align: center; border: 1px solid var(--k-line); border-radius: 8px; }
	.empty p { margin: 0; }
	.att-fold { display: inline-flex; align-items: center; gap: 4px; min-height: 40px; margin-top: 8px; padding: 0 4px; font-size: 12px; font-weight: 500; color: var(--k-fg-muted); background: none; border: 0; cursor: pointer; }
	.att-fold:hover { color: var(--k-fg); }
	@media (max-width: 639.98px) { .att-fold { min-height: 44px; } }
</style>
