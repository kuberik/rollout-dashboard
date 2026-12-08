<svelte:options runes={true} />

<script lang="ts">
	/**
	 * THE /activity LEDGER ROW (round 5, lane activity, 2026-11-30). Luka on the feed: "can be way better formatted ... remove these
	 * colored status message or at least change it somehow. it's very crude as is". FeedRow (still the /apps/<name> Recent activity row)
	 * printed a coloured clause ("failed its health check" in red, "is deploying" in blue) and no hint of WHAT moved.
	 *
	 * ROLE: one release's deploy in the fleet feed, read on aligned tracks: mark · app · state · env · change (commit title over
	 * build → build and the person) · time · disclosure. Why not FeedRow: its tracks are mark · app · sentence, and the sentence IS the
	 * coloured clause; it also has no change title. REFERENCE: a deployments list (Vercel's: status dot + one word, commit message
	 * over its ref, author, age) for the anatomy; the History tab's row for the title source (single-sha lookup, `buildTitle`).
	 *
	 * COLOUR: the mark only (WaveMark's 10px filled disc, the strips' dot). The word is fg ink, every state. The env chip keeps its
	 * identity colour (owner rule). Superseded failures are the gray resolved dot.
	 *
	 * WIDE (card ≥ 1040px): one grid row, every column at the same x in every row. NARROW (< 1040px): app · time · chevron on line 1;
	 * the change title on line 2 (the same order as wide: who, what, then the facts); state · env · build → build · person on line 3.
	 */
	import type { Snippet } from 'svelte';
	import { createQuery } from '@tanstack/svelte-query';
	import AppGlyph from '$lib/components/AppGlyph.svelte';
	import Avatar from '$lib/components/Avatar.svelte';
	import WaveMark from '$lib/components/WaveMark.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import SkeletonBar from '$lib/components/skeleton/SkeletonBar.svelte';
	import { ChevronDownOutline, ArrowUpOutline, CheckCircleOutline, UndoOutline, CloseCircleOutline, RefreshOutline, ClockOutline, PauseOutline, BadgeCheckOutline, MapPinOutline } from 'flowbite-svelte-icons';
	import type { ActivityKind } from '$lib/view-models/activity-verb';
	import { commitQueryOptions } from '$lib/api/commit';
	import { commitPullsQueryOptions } from '$lib/api/commit-pulls';
	import { buildTitle } from '$lib/view-models/build-title';
	import { shortRevision } from '$lib/version-utils';
	import ChangeIdentity from '$lib/components/new/identity/ChangeIdentity.svelte';
	import { bareCommitTitle, changeRef, prFromCommitTitle } from '$lib/components/new/identity/identity';
	import type { FeedMark } from '$lib/view-models/feed-row-state';
	import type { WaveMark as WaveMarkModel } from '$lib/view-models/wave-mark';
	import type { EnvironmentTheme } from '$lib/environment-theme';
	import type { Actor } from '$lib/actor';

	let {
		app,
		href,
		word,
		kind = null,
		wordKind = null,
		mark,
		markLabel,
		chip = null,
		theme = null,
		envText = null,
		from = null,
		to = null,
		commit = null,
		githubConnected = false,
		actor = null,
		age,
		expandable = false,
		open = false,
		ontoggle,
		toggleLabel = 'Show details',
		children
	}: {
		app: string;
		href: string;
		/** one neutral state word (`feedWord`) */
		word: string;
		/** the outcome, for its icon and tone (Promoted = green arrow up, Rolled back = amber undo, Failed = red, …) */
		kind?: ActivityKind | null;
		/** a failure's kind, after the word in the same ink ("· health check") */
		wordKind?: string | null;
		mark: FeedMark;
		/** the full phrase the word shortens, for the mark's label and the row's title */
		markLabel: string;
		chip?: string | null;
		theme?: EnvironmentTheme | null;
		/** several environments (a release's fan-out): the product's joined text instead of one chip */
		envText?: string | null;
		from?: string | null;
		to?: string | null;
		/** the build's own commit, for its title (single-sha lookup, as the History tab asks it) */
		commit?: { owner: string; repo: string; sha: string; cluster?: string } | null;
		githubConnected?: boolean;
		actor?: Actor | null;
		age: string;
		expandable?: boolean;
		open?: boolean;
		ontoggle?: () => void;
		toggleLabel?: string;
		children?: Snippet;
	} = $props();

	/* ask GitHub only once the row is on screen: a 30-day feed is hundreds of rows */
	let seen = $state(false);
	function onScreen(node: HTMLElement) {
		if (typeof IntersectionObserver === 'undefined') {
			seen = true;
			return;
		}
		const io = new IntersectionObserver(
			(es) => {
				if (es.some((e) => e.isIntersecting)) {
					seen = true;
					io.disconnect();
				}
			},
			{ rootMargin: '400px 0px' }
		);
		io.observe(node);
		return { destroy: () => io.disconnect() };
	}

	const wantsTitle = $derived(!!commit && githubConnected);
	const commitQuery = createQuery(() =>
		commitQueryOptions({
			owner: commit?.owner ?? '',
			repo: commit?.repo ?? '',
			sha: commit?.sha ?? '',
			cluster: commit?.cluster,
			enabled: wantsTitle && seen
		})
	);
	const title = $derived(buildTitle(commitQuery.data));
	const titleState = $derived<'none' | 'pending' | 'title' | 'sha'>(
		!wantsTitle ? 'none' : title ? 'title' : commitQuery.isError ? 'sha' : 'pending'
	);

	const waveMark = $derived<WaveMarkModel | null>(
		{ slices: [{ kind: mark === 'resolved' ? 'recovered' : mark, count: 1, share: 1, from: 0, to: 1 }], mixed: false, label: markLabel, yours: false }
	);
	/* the outcome reads at a glance: an icon and a tone per kind, on an outline badge (Luka 2026-12-08: "visuals are even better") */
	const OUTCOME: Record<ActivityKind, { icon: typeof ArrowUpOutline; tone: 'success' | 'progress' | 'active' | 'warning' | 'danger' | 'held' }> = {
		promoted: { icon: ArrowUpOutline, tone: 'success' },
		deployed: { icon: CheckCircleOutline, tone: 'success' },
		rolledBack: { icon: UndoOutline, tone: 'warning' },
		failed: { icon: CloseCircleOutline, tone: 'danger' },
		failedHealthCheck: { icon: CloseCircleOutline, tone: 'danger' },
		deploying: { icon: RefreshOutline, tone: 'active' },
		checking: { icon: ClockOutline, tone: 'progress' },
		paused: { icon: PauseOutline, tone: 'held' },
		held: { icon: PauseOutline, tone: 'held' },
		approved: { icon: BadgeCheckOutline, tone: 'success' },
		pinned: { icon: MapPinOutline, tone: 'held' }
	};
	/* a superseded failure is history, not alarm: its pill goes quiet like its gray dot */
	const outcome = $derived(kind ? { ...OUTCOME[kind], tone: mark === 'resolved' ? ('held' as const) : OUTCOME[kind].tone } : null);
	const ref = $derived(from && to ? `${from} → ${to}` : (to ?? ''));
	/* identity: the change's ref and author come from its commit; the actor is the person who deployed it */
	/* identity r1 (exp/identity): a change that came through a PR is spelled #PR (GitHub's "pull requests associated with a commit"), a sha only for a direct commit */
	const pullsQuery = createQuery(() =>
		commitPullsQueryOptions({ owner: commit?.owner ?? '', repo: commit?.repo ?? '', sha: commit?.sha ?? '', cluster: commit?.cluster, enabled: wantsTitle && seen && titleState === 'title' })
	);
	const pull = $derived(pullsQuery.data?.find((x) => x.state === 'merged') ?? pullsQuery.data?.[0] ?? null);
	const changeId = $derived(commit ? changeRef({ prNumber: pull?.number ?? prFromCommitTitle(title), prHref: pull?.htmlUrl ?? null, sha: commit.sha, commitHref: commitQuery.data?.htmlUrl ?? null, repo: `${commit.owner}/${commit.repo}` }) : null);
	const author = $derived(titleState === 'title' ? (commitQuery.data?.author ?? null) : null);
	const who = $derived(author ?? (actor?.kind === 'person' ? actor.name : null));
	const deployer = $derived(actor && actor.kind === 'person' && author && actor.name.toLowerCase() !== author.toLowerCase() ? actor : null);
</script>

<li class="flr tap-zone" data-feed-row data-mark={mark} title={markLabel} use:onScreen>
	<div class="flr-in">
		<span class="flr-mk">
			{#if waveMark}<WaveMark mark={waveMark} />{:else}<span class="flr-dot" role="img" aria-label={markLabel}></span>{/if}
		</span>
		<div class="flr-id">
			<AppGlyph name={app} size={20} />
			<a {href} class="tap-link flr-nm">{app}</a>
		</div>
		<div class="flr-meta">
			<span class="flr-state" title={ref || undefined}><span class="flr-wl" data-tone={outcome?.tone}>{#if outcome}<outcome.icon class="flr-oi" aria-hidden="true" />{/if}<span class="flr-word" data-feed-word>{word}</span>{#if wordKind}<span class="flr-kind" data-feed-kind>{` · ${wordKind}`}</span>{/if}</span></span>
			<span class="flr-env">
				{#if chip}<Chip role="env" {theme} label={chip} />{:else if envText}<span class="t-meta flr-envt">{envText}</span>{/if}
			</span>
		</div>
		<!-- identity (exp/identity): the change cell is the change, spelled like every list: its title, then #PR (or the short sha of a direct
		     commit) · its author; the person who deployed it, when that is someone else, after. The build → build moved to the deploy's own
		     cell (under the state word): a version never stands beside a change title. The app is the row's lead. -->
		<div class="flr-change">
			{#if titleState === 'title'}
				<span class="flr-title" data-feed-title>{bareCommitTitle(title ?? '')}</span>
			{:else if titleState === 'pending'}
				<span class="flr-title"><SkeletonBar width="w-56" height="h-3.5" inline /></span>
			{:else if titleState === 'sha' && commit}
				<span class="flr-title t-code-sm text-fg-subtle">{shortRevision(commit.sha)}</span>
			{/if}
			{#if (titleState === 'title' && changeId) || who}<ChangeIdentity layout="meta" ref={titleState === 'title' ? changeId : null} author={who} class="flr-sub">
				{#snippet tail()}{#if deployer}<span class="flr-by" data-feed-deployer><Avatar name={deployer.name} src={deployer.src} kind={deployer.kind} size={16} /><span>deployed by {deployer.name}</span></span>{/if}{/snippet}
			</ChangeIdentity>{/if}
		</div>
		<span class="flr-age t-meta">{age}</span>
		<span class="flr-ch">
			{#if expandable}
				<button type="button" class="flr-tg" aria-expanded={open} aria-label={open ? 'Hide details' : toggleLabel} onclick={ontoggle}>
					<ChevronDownOutline class="h-4 w-4 transition-transform {open ? 'rotate-180' : ''}" aria-hidden="true" />
				</button>
			{/if}
		</span>
	</div>
	{#if open && children}
		<div class="flr-detail">{@render children()}</div>
	{/if}
</li>

<style>
	.flr { position: relative; padding: 0 16px; min-width: 0; list-style: none; }
	.flr:hover { background: var(--k-hover); }
	.flr-in {
		display: grid;
		grid-template-columns: 16px minmax(0, 1fr) auto 32px;
		grid-template-areas: 'mk id age ch' '. change change change' '. meta meta meta';
		column-gap: 12px;
		row-gap: 4px;
		align-items: center;
		padding: 12px 0;
		border-top: 1px solid var(--k-line-subtle);
	}
	:global(.lc-rows > .flr:first-child) .flr-in { border-top: 0; }
	.flr-mk { grid-area: mk; display: grid; place-items: center; width: 16px; }
	.flr-dot { width: 10px; height: 10px; border-radius: 9999px; background: var(--k-fg-disabled); }
	.flr-id { grid-area: id; display: flex; align-items: center; gap: 8px; min-width: 0; }
	.flr-nm { font-size: 14px; line-height: 20px; font-weight: 600; letter-spacing: -0.004em; color: var(--k-fg); overflow-wrap: anywhere; }
	.flr-nm:hover { text-decoration: underline; }
	.flr-meta { grid-area: meta; display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; min-width: 0; }
	.flr-state { white-space: nowrap; }
	.flr-wl { display: inline-flex; align-items: center; gap: 4px; align-self: flex-start; }
	/* an outline badge: the hue is the icon and the rim only, the word stays fg ink (Luka 2026-12-08: filled pills too colourful) */
	.flr-wl[data-tone] { padding: 1px 8px 1px 6px; border-radius: 9999px; border: 1px solid color-mix(in oklch, var(--k-tone-fg) 45%, transparent); }
	.flr-wl[data-tone] :global(.flr-oi) { color: var(--k-tone-fg); }
	.flr-wl[data-tone='success'] { --k-tone-fg: var(--k-success-fg); --k-tone-tint: var(--k-success-tint); }
	.flr-wl[data-tone='progress'] { --k-tone-fg: var(--k-progress-fg); --k-tone-tint: var(--k-progress-tint); }
	.flr-wl[data-tone='active'] { --k-tone-fg: var(--k-active-fg); --k-tone-tint: var(--k-active-tint); }
	.flr-wl[data-tone='warning'] { --k-tone-fg: var(--k-warning-fg); --k-tone-tint: var(--k-warning-tint); }
	.flr-wl[data-tone='danger'] { --k-tone-fg: var(--k-danger-fg); --k-tone-tint: var(--k-danger-tint); }
	.flr-wl[data-tone='held'] { --k-tone-fg: var(--k-held-fg); --k-tone-tint: var(--k-held-tint); }
	.flr-wl :global(.flr-oi) { width: 14px; height: 14px; flex: none; }
	.flr-word { font-size: 14px; line-height: 20px; font-weight: 500; color: var(--k-fg); }
	.flr-kind { font-size: 14px; line-height: 20px; font-weight: 400; color: var(--k-fg); }
	.flr-env { display: inline-flex; align-items: center; min-width: 0; }
	.flr-envt { color: var(--k-fg-muted); }
		.flr-change { grid-area: change; display: flex; flex-direction: column; gap: 2px; min-width: 0; }
	.flr-change:empty { display: none; }
	.flr-title { font-size: 14px; line-height: 20px; color: var(--k-fg-muted); overflow-wrap: anywhere; }
	.flr-change :global(.flr-sub) { display: flex; }
	.flr-by { display: inline-flex; align-items: center; gap: 6px; }
	.flr-age { grid-area: age; color: var(--k-fg-subtle); text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
	.flr-ch { grid-area: ch; display: grid; place-items: center; width: 32px; margin: -6px 0; }
	.flr-tg { display: grid; place-items: center; width: 32px; height: 32px; border-radius: 6px; color: var(--k-fg-subtle); }
	.flr-tg:hover { background: var(--k-hover); color: var(--k-fg); }
	.flr-detail { padding: 0 0 12px 28px; }
	@media (pointer: coarse) {
		.flr-tg { width: 44px; height: 44px; }
		.flr-ch { width: 44px; margin: -12px 0; }
	}

	/* WIDE: one row of tracks. mark | app | state | env | change (title over build → build) | person | time | chevron */
	@container (min-width: 1040px) {
		.flr-in {
			/* the change track stops at 36rem (about twice a long commit title) so the time stays one glance from it; spare width
			   collects after the time, the chevron stays hard right (AD r5 #1: 2461px between title and time at 3840). The person sits on
			   the change's second line beside the build (who shipped it), not in a column of its own that is empty on most rows. */
			grid-template-columns: 16px 12rem 10.5rem 9rem minmax(0, 36rem) 2.75rem minmax(0, 1fr) 32px;
			grid-template-areas: 'mk id word env change age . ch';
			column-gap: 16px;
			min-height: 56px;
			padding: 8px 0;
		}
		/* the meta strip dissolves into the row's own tracks */
		.flr-meta { display: contents; }
		.flr-state { grid-area: word; white-space: normal; display: flex; flex-direction: column; gap: 2px; }
		.flr-env { grid-area: env; }
		.flr-change:empty { display: flex; }
		.flr-ch { margin: 0; }
		.flr-detail { padding-left: 32px; }
	}
	@media (pointer: coarse) {
		@container (min-width: 1040px) { .flr-in { grid-template-columns: 16px 12rem 10.5rem 9rem minmax(0, 36rem) 2.75rem minmax(0, 1fr) 44px; } }
	}
</style>
