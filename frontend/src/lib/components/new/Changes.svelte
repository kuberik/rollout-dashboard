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
	import { InboxOutline, CodeBranchOutline, UsersGroupOutline } from 'flowbite-svelte-icons';
	import { pageTitle } from '$lib/page-title';
	import FailureBanner from './FailureBanner.svelte';
	import SectionHeader from '$lib/components/SectionHeader.svelte';
	import RepoGrid from '$lib/components/RepoGrid.svelte';
	import RepoCard from '$lib/components/RepoCard.svelte';
	import ChangesPlumb from './ChangesPlumb.svelte';
	import ChangesWhy from './ChangesWhy.svelte';
	import ChangesBefore from './ChangesBefore.svelte';
	import ChangesAttention from './ChangesAttention.svelte';
	import { teamSplit } from './changes-plumb';
	import { ChevronDownOutline } from 'flowbite-svelte-icons';
	import { truthAttrs } from './data';
	import { changesPage } from './changes-page';
	import { yourChanges } from './your-changes';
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
	/* identity r3: Your changes counts as Home does (one model, new/your-changes.ts): what is in flight, then what rests at its stop */
	const Y = $derived(yourChanges(hs));
	const yourRollup = $derived([`${Y.inFlight.size} in flight`, ...(Y.rest.size ? [`${Y.rest.size} at rest`] : [])]);
	/* changes-list-why (2026-12-03): the page rebuilt from its "why visit" note (CHANGES-WHY.md) behind ?opt=why. It folds Attention into
	   the rows (each stopped change names its cause) and Team into one digest card; the default stays as is until Luka OKs it.
	   Removal behind the opt: the Attention cards and the Team repo-card grid (needs Luka's OK). */
	const why = $derived(page.url.searchParams.get('opt') === 'why');
	const b = $derived(P.banner);
	/* ?opt=before: the page as it was before changes-improve r1 (a verbatim copy, for the before/after) */
	/* Luka 2026-12-05: opt=all (one list, quick filters) is the default; ?opt=before is the previous default (this page's body) */
	const before = $derived(!['before', 'why'].includes(page.url.searchParams.get('opt') ?? ''));
	/* N7: this page's rollups are neutral ink: the danger / held parts become plain strings here (shared SectionHeader and RepoCard are not touched) */
	const plain = (r: typeof P.teamRollup) => r.map((x) => (typeof x === 'string' ? x : x.text));
	/* N4: the counts are said once, on the In flight card; the section header only says how many repos */
	const reposWord = $derived(`${P.counts.repos} ${P.counts.repos === 1 ? 'repo' : 'repos'}`);
	/* N2: the Team grid shows the repos with a stopped change first (capped); the rest sit behind one fold */
	/* r2 D-3: the Team grid's columns come from its own box with the page-local breakpoints below (1 / 2 from 760 / 3 from 1480 / 4 from 2000), so the
	   visible count is whole rows and no row ends in a lone card. "N more repos" opens ONE more whole-row batch (never the whole fleet). */
	let teamW = $state(0);
	const teamCols = $derived(teamW >= 2000 ? 4 : teamW >= 1480 ? 3 : teamW >= 760 ? 2 : teamW > 0 ? 1 : 3);
	let teamBatches = $state(0);
	const T = $derived(teamSplit(P.team, teamCols, teamBatches));
</script>

<svelte:head><title>{pageTitle('Changes')}</title></svelte:head>

{#if before}
	<ChangesBefore state={hs} />
{:else}
<div class="w-full px-4 py-6 sm:px-6" data-page="changes" data-truth-page="changes">
	<h1 class="sr-only">Changes</h1>
	<div class="flex min-w-0 flex-col gap-8" data-changes-page>
		{#if b}
			<div class="contents" data-truth-kind="banner" data-truth-app={b.p.ride.app} data-truth-href={b.openHref} data-truth-group="failed" {...b.p.ride.row ? truthAttrs(b.p.ride.row) : {}}>
				<FailureBanner {b} />
			</div>
		{/if}

		{#if P.attention.length && !why}
			<ChangesAttention items={P.attention} state={hs} />
		{/if}

		<section id="your-changes" data-section="mine">
			{#if !why}<SectionHeader title="Your changes" icon={CodeBranchOutline} rollup={yourRollup} />{/if}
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

		{#if P.team.length && !why}
			<section id="team" data-section="team">
				<SectionHeader title="Team" icon={UsersGroupOutline} rollup={plain(P.teamRollup)} />
				<div bind:clientWidth={teamW}>
					<RepoGrid team class="rg-over">
						{#each T.shown as r (r.repo)}<RepoCard model={r.card} href={r.href} team />{/each}
					</RepoGrid>
				</div>
				{#if T.more.length || teamBatches > 0}
					<div class="mt-3 flex flex-wrap items-center gap-2" data-team-folds>
						{#if T.more.length}
							<button type="button" class="btn btn-secondary btn-xs t-ui-sm fold-ring" data-team-more onclick={() => teamBatches++}>
								{T.more.length} more repos<ChevronDownOutline class="h-3.5 w-3.5" aria-hidden="true" />
							</button>
						{/if}
						{#if teamBatches > 0}
							<button type="button" class="btn btn-secondary btn-xs t-ui-sm fold-ring" data-team-less onclick={() => (teamBatches = 0)}>Show less</button>
						{/if}
						{#if T.more.length}<a href="/apps" class="btn btn-ghost btn-xs t-ui-sm fold-ring" data-team-all>All apps</a>{/if}
					</div>
				{/if}
			</section>
		{/if}
	</div>
</div>
{/if}

<style>
	section { scroll-margin-top: 16px; }
	/* N8: RepoCard env pills wrapped a lone "prod" at 3 columns (cards ~375px at 1440). Page-local: 1 column under 760px of grid, 2 up to 1480, 3 from 1480, 4 from 2000
	   (cards stay >= ~480px). The shared RepoGrid keeps its own 1/2/3/4 steps for every other page. */
	:global(.rg-over) :global(.rg) { align-items: stretch; }
	@container (min-width: 760px) { :global(.rg-over) :global(.rg) { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
	@container (min-width: 1480px) { :global(.rg-over) :global(.rg) { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
	@container (min-width: 2000px) { :global(.rg-over) :global(.rg) { grid-template-columns: repeat(4, minmax(0, 1fr)); } }
	/* r2b 3b: on a phone the Team rollup sits on its own line under the title and never breaks inside an item (items are nowrap; whole items drop) */
	@media (max-width: 639.98px) {
		#team :global(.section-header) { flex-wrap: wrap; }
		#team :global(.section-header .dot-list) { flex: 1 0 100%; margin-left: 0; margin-top: 0; padding-left: 24px; }
	}
	.empty { display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 32px 16px; text-align: center; border: 1px solid var(--k-line); border-radius: 8px; }
	.empty p { margin: 0; }
</style>
