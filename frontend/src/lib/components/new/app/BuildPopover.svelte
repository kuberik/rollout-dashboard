<svelte:options runes={true} />

<script lang="ts" module>
	/** one commit of the build's range (data.ts rangeOfBuild: the History tab's "In this release") */
	export type BuildCommit = { sha: string; title: string; author: string | null };
	/** one build folded into "N builds not running anywhere" */
	export type FoldedBuild = { build: string; title: string | null; pr: number | null; author?: string | null; age: string; href: string | null };
	/** the PR whose checks the build's line reads (ensurePrMeta, the change page's own source) */
	export type PrRef = { owner: string; repo: string; number: number };
	/** rows shown before "+N more": the popover is the same size at any volume (FILM-BAR 5c) */
	export const POP_ROWS = 5;
	export const FOLD_ROWS = 6;
</script>

<script lang="ts">
	/**
	 * THE BUILD CARD BEHIND A LEDGER ROW (app page `?opt=film`, Luka 2026-12-04: "it's weird how the build is expanded to show more
	 * details. the whole builds card is then weirdly animated, and the design of those extra details is not pretty at all").
	 *
	 * ROLE: the details of one build of the Builds ledger (AppBuilds), or (`folded`) the list behind its "N builds not running anywhere"
	 * row. A build: its change (`#PR title`, never truncated), who and when (Avatar, author, built age, how far behind the newest), the
	 * COMMITS in it (sha + title, five rows then "+N more"), the PR's checks (one line, when the mock knows them) and its actions (Deploy
	 * to the next place; Open change). It does NOT list the places that run it: the ledger draws them right under the row.
	 * It FLOATS (position fixed, clamped to the viewport) so opening it moves nothing: the card keeps its height, no row slides.
	 * PHONE (< 640): a BOTTOM SHEET, the product's one phone sheet shell (DependencyCellSheet / ApprovalLayer: fixed, `inset-x-2
	 * bottom-2`, `bg-overlay`, 8px radius, 40% scrim, fly-in, aria-modal, scroll lock), so it never covers the banner above the card
	 * by flipping over it; the scrim and Escape close it, focus returns to the row, every control is 44px.
	 *
	 * WHY NOTHING FITS: the old in-card disclosure grew the card and pushed every row below it; EnvSitePicker is the right shell but its
	 * body is a list of sites (no change, author or action), and it is shared (not this lane's to widen). RulePopover renders in flow on a
	 * phone (it would push the page). So this borrows EnvSitePicker's CHROME and PLACEMENT (radius 8, surface, 1px line,
	 * `--k-shadow-overlay`, 6px below the anchor, flipped above when it would leave the viewport; outside click, Escape and focus
	 * leaving close it, Escape returns focus to the row). No new shape: the action is `.btn-secondary`, the link is `.nav-link`.
	 */
	import Avatar from '$lib/components/Avatar.svelte';
	import ChangeIdentity from '../identity/ChangeIdentity.svelte';
	import StatusMark from '$lib/components/StatusMark.svelte';
	import { PlaySolid, ArrowRightOutline, CloseOutline } from 'flowbite-svelte-icons';
	import { fade, fly } from 'svelte/transition';
	import { portal } from '$lib/a11y.svelte';
	import { ensurePrMeta } from '$lib/stores/pr-meta.svelte';
	import { avatarSrc, isViewer, personName } from '../data';

	let {
		open = false,
		onclose,
		anchor,
		id,
		build,
		title,
		pr,
		author,
		age,
		lag,
		commits = [],
		prRef = null,
		folded = null,
		deploy = null,
		changeHref = null,
		titleOnRow = false
	}: {
		open?: boolean;
		/** the owner closes it (one popover per card: AppBuilds holds which build is open) */
		onclose: () => void;
		anchor: HTMLElement | undefined;
		id: string;
		build: string;
		title: string | null;
		pr: number | null;
		author: string | null;
		/** "built 25m ago" */
		age: string;
		/** "1 build behind" / "Newest" / "" */
		lag: string;
		/** the commits in the build when the mock knows its range */
		commits?: BuildCommit[];
		/** the build's PR, to read its checks */
		prRef?: PrRef | null;
		/** set: this is the fold's popover, listing these builds (build/title/pr/author/age are ignored) */
		folded?: FoldedBuild[] | null;
		/** the Deploy the default page's disclosure offered (the build's first deploy target) */
		deploy?: { place: string; run: () => void } | null;
		/** the build's change page, when it has a PR */
		changeHref?: string | null;
		/** the row already prints this build's #PR title (unsettled builds): the anchored popover then has no head, it says only what the row does not (r5b). The phone sheet keeps its head: it is detached from the row. */
		titleOnRow?: boolean;
	} = $props();
	/* the author as a person (the display name every page prints; "you" for the viewer, with no avatar, as Facia/ChangeHistory do) */
	const who = $derived(author ? (isViewer(author) ? 'you' : personName(author) ?? author) : null);

	let panel: HTMLElement | undefined = $state();

	/* phone: the bottom sheet (matchMedia where the browser has it) */
	let sheet = $state(false);
	$effect(() => {
		const q = typeof matchMedia === 'function' ? matchMedia('(max-width: 639.98px)') : null;
		const set = () => (sheet = q ? q.matches : window.innerWidth < 640);
		set();
		q?.addEventListener?.('change', set);
		window.addEventListener('resize', set);
		return () => { q?.removeEventListener?.('change', set); window.removeEventListener('resize', set); };
	});
	const pr_ = $derived(open && !folded && prRef ? ensurePrMeta(prRef.owner, prRef.repo, prRef.number) : null);
	const checks = $derived.by(() => {
		const c = pr_?.data?.checks;
		if (!c || c.state === 'none') return null;
		if (c.state === 'failure') { const f = Math.max(c.failed, 1); return { mark: 'failed' as const, word: `${f} failed` }; }
		if (c.state === 'pending') return { mark: 'checking' as const, word: `${c.total} pending` };
		return { mark: 'passed' as const, word: `${c.total} passed` };
	});

	function place() {
		if (sheet || !anchor || !panel) return;
		const r = anchor.getBoundingClientRect();
		const vw = document.body.clientWidth || document.documentElement.clientWidth;
		const m = 8;
		const vh = document.documentElement.clientHeight;
		const w = panel.offsetWidth, h = panel.offsetHeight;
		/* from 640: the panel's text (1px border + 12px inset) starts on the build id's column (x 44 of the row), never on the card's edge */
		const textLeft = r.left + 31;
		const left = Math.min(Math.max(m, textLeft), Math.max(m, vw - w - m));
		const below = r.bottom + 6;
		const top = below + h > vh - 8 && r.top - h - 6 > 8 ? r.top - h - 6 : below;
		panel.style.left = `${left}px`;
		panel.style.top = `${top}px`;
	}
	function close(refocus = false) {
		onclose();
		if (refocus) anchor?.focus();
	}
	$effect(() => {
		if (!open) return;
		place();
		const raf = requestAnimationFrame(place);
		let unlock = () => {};
		if (sheet) {
			const w = window as unknown as { __scrollLockCount?: number };
			w.__scrollLockCount = (w.__scrollLockCount ?? 0) + 1;
			document.documentElement.classList.add('scroll-locked');
			unlock = () => {
				w.__scrollLockCount = Math.max(0, (w.__scrollLockCount ?? 1) - 1);
				if (w.__scrollLockCount === 0) document.documentElement.classList.remove('scroll-locked');
			};
			requestAnimationFrame(() => panel?.querySelector<HTMLElement>('[data-sheet-close]')?.focus());
		}
		const onDoc = (e: MouseEvent) => {
			if (sheet) return;
			const path = e.composedPath();
			if (panel && !path.includes(panel) && !(anchor && path.includes(anchor))) close(document.activeElement === document.body || !document.activeElement);
		};
		const onKey = (e: KeyboardEvent) => {
			if (e.key === 'Escape') close(true);
		};
		const onFocus = (e: FocusEvent) => {
			if (sheet) return;
			const t = e.target as Node | null;
			if (panel && t && !panel.contains(t) && !(anchor && anchor.contains(t))) close();
		};
		document.addEventListener('focusin', onFocus);
		document.addEventListener('click', onDoc, true);
		document.addEventListener('keydown', onKey);
		window.addEventListener('scroll', place, true);
		window.addEventListener('resize', place);
		return () => {
			cancelAnimationFrame(raf);
			unlock();
			document.removeEventListener('focusin', onFocus);
			document.removeEventListener('click', onDoc, true);
			document.removeEventListener('keydown', onKey);
			window.removeEventListener('scroll', place, true);
			window.removeEventListener('resize', place);
		};
	});
</script>

{#snippet body()}
	{#if folded}
		<!-- r5b AD B3: every folded build is listed (no "+N more"), one line per row at a fixed height; a long title truncates with the
		     whole title in its tooltip; the change reads title then #PR (exp/identity), never "#PR title" -->
		<div class="bp-list bp-fold" data-build-pop-fold>
			{#each folded as f (f.build)}
				{#if f.href}
					<a href={f.href} class="bp-row bp-link bp-one" onclick={() => close()} data-fold-row>
						<span class="t-code-sm shrink-0 text-fg-subtle">{f.build}</span>
						<span class="bp-ttl t-meta text-fg-muted" title={f.title ?? undefined}>{f.title ?? ''}</span>
						<span class="bp-pr t-meta text-fg-subtle">{f.pr ? `#${f.pr}` : ''}</span>
						{@render foldWho(f.author)}
						<span class="bp-age t-meta shrink-0 tabular-nums text-fg-subtle">{f.age}</span>
					</a>
				{:else}
					<div class="bp-row bp-one" data-fold-row>
						<span class="t-code-sm shrink-0 text-fg-subtle">{f.build}</span>
						<span class="bp-ttl t-meta text-fg-muted" title={f.title ?? undefined}>{f.title ?? ''}</span>
						<span class="bp-pr t-meta text-fg-subtle"></span>
						{@render foldWho(f.author)}
						<span class="bp-age t-meta shrink-0 tabular-nums text-fg-subtle">{f.age}</span>
					</div>
				{/if}
			{/each}
					</div>
	{:else}
		<div class="bp-meta t-meta tabular-nums text-fg-subtle" data-build-pop-facts>
			{#if title && (sheet || !titleOnRow)}<span class="t-code-sm text-fg-subtle" data-build-pop-id>{build}</span>{/if}
			{#if author && who && !title}<span class="inline-flex items-center gap-2 text-fg-muted" data-build-pop-who>{#if !isViewer(author)}<Avatar name={who} src={avatarSrc(author)} size={16} />{/if}{who}</span>{/if}
			<span>{age}</span>
			{#if lag}<span>{lag}</span>{/if}
		</div>
		{#if commits.length}
			<div class="bp-list" data-build-pop-commits>
				{#each commits.slice(0, POP_ROWS) as c (c.sha)}
					<div class="bp-row bp-one" data-commit-row><span class="t-code-sm shrink-0 text-fg-subtle">{c.sha}</span><span class="bp-ttl t-meta text-fg-muted" title={c.title}>{c.title}</span></div>
				{/each}
				{#if commits.length > POP_ROWS}<div class="bp-more t-meta text-fg-subtle" data-build-pop-more>+{commits.length - POP_ROWS} more</div>{/if}
			</div>
		{/if}
		{#if checks}
			<div class="bp-checks t-meta text-fg-muted" data-build-pop-checks><StatusMark state={checks.mark} />Checks<span class="text-fg-subtle">{checks.word}</span></div>
		{/if}
		{#if deploy || changeHref}
			<div class="bp-acts">
				{#if deploy}<button type="button" class="btn btn-secondary btn-xs gap-2 max-sm:min-h-11 max-sm:px-3.5" aria-label="Deploy {build} to {deploy.place}" title="Deploy {build} to {deploy.place}" onclick={() => { const d = deploy; close(); d?.run(); }} data-build-pop-deploy><PlaySolid class="h-3.5 w-3.5" aria-hidden="true" />Deploy</button>{/if}
				{#if changeHref}<a href={changeHref} class="nav-link t-ui-sm ml-auto !py-0 max-sm:min-h-11" data-build-pop-change>Open change<ArrowRightOutline class="h-3 w-3" aria-hidden="true" /></a>{/if}
			</div>
		{/if}
	{/if}
{/snippet}
{#snippet foldWho(a: string | null | undefined)}
	<!-- r5c phone B3 (identity): a fold row is a build row, so it carries the author (avatar; the name drops first on a phone) -->
	<!-- r5d AD: the author is its avatar only (the name is the tooltip), the viewer's own disc included, so every row keeps one track -->
	<span class="bp-who inline-flex items-center" title={a ? (isViewer(a) ? 'you' : personName(a) ?? a) : undefined} data-fold-who={a ? '' : undefined}>{#if a}<Avatar name={personName(a) ?? a} src={avatarSrc(a)} size={16} />{/if}</span>
{/snippet}
{#snippet head()}
	{#if !folded && title}<!-- identity (exp/identity): the change's one spelling, title over #PR · author --><span class="min-w-0" data-build-pop-title><ChangeIdentity title={title} ref={pr != null ? { label: `#${pr}`, href: null, kind: 'pr' } : null} author={author} /></span>{:else}<span class="t-ui min-w-0 text-fg" data-build-pop-title>{#if folded}{folded.length} builds not running anywhere{:else}No change recorded{/if}</span>{/if}
	<!-- r5c phone B3 (identity): no version beside the change title; the build id leads the facts line -->{#if !folded && !title}<span class="t-code-sm shrink-0 text-fg-subtle">{build}</span>{/if}
{/snippet}

{#if open && sheet}
	<div use:portal>
		<div class="fixed inset-0 z-[69] bg-black/40" transition:fade={{ duration: 120 }} aria-hidden="true" onclick={() => close(true)} data-build-pop-scrim></div>
		<div bind:this={panel} {id} role="dialog" aria-modal="true" aria-label={folded ? 'Builds not running anywhere' : `Build ${build}`} data-build-pop={folded ? 'fold' : build} data-build-sheet
			class="fixed inset-x-2 bottom-2 z-[70] flex max-h-[80dvh] flex-col overflow-y-auto rounded-lg bg-overlay pb-[calc(env(safe-area-inset-bottom,0px)+8px)]" transition:fly={{ y: 24, duration: 140 }}>
			<div class="bp-head bp-head-sheet">
				{@render head()}
				<button type="button" class="ml-auto flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-fg-muted hover:text-fg" aria-label="Close" onclick={() => close(true)} data-sheet-close><CloseOutline class="h-5 w-5" /></button>
			</div>
			{@render body()}
		</div>
	</div>
{:else if open}
	<div bind:this={panel} {id} class="build-pop" style="position: fixed" role="dialog" aria-label={folded ? 'Builds not running anywhere' : `Build ${build}`} data-build-pop={folded ? 'fold' : build}>
		{#if folded || !titleOnRow}<div class="bp-head">{@render head()}</div>{/if}
		{@render body()}
	</div>
{/if}

<style>
	/* EnvSitePicker's chrome (radius 8, surface, 1px line, overlay shadow); 4px rhythm inside, 8/12 insets */
	.build-pop {
		z-index: 60;
		width: 340px;
		max-width: calc(100vw - 32px);
		padding: 4px 0;
		border: 1px solid var(--k-line);
		border-radius: 8px;
		background-color: var(--k-surface);
		box-shadow: var(--k-shadow-overlay);
	}
	.bp-head {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 12px;
		padding: 8px 12px 4px;
		overflow-wrap: anywhere;
	}
	.bp-meta {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		column-gap: 12px;
		row-gap: 4px;
		padding: 0 12px 8px;
	}
	.bp-head-sheet { padding: 4px 4px 0 16px; align-items: flex-start; }
	/* r5b: no head when the row already prints the title, so the facts line opens the panel at the head's own inset */
	.build-pop > .bp-meta:first-child { padding-top: 8px; }
	.bp-list { display: grid; padding: 4px 0; border-top: 1px solid var(--k-line-subtle, var(--k-line)); }
	.bp-row { display: flex; align-items: baseline; gap: 8px; padding: 4px 12px; overflow-wrap: anywhere; }
	.bp-link { min-height: 32px; align-items: center; }
	.bp-link:hover, .bp-link:focus-visible { background-color: var(--k-hover); }
	.bp-link:focus-visible { outline: 2px solid var(--k-line-strong); outline-offset: -2px; }
	.bp-more { padding: 4px 12px; }
	/* r5b AD B3: list rows are one line at one height (the film's rows); the title gives way with an ellipsis */
	.bp-one { height: 32px; align-items: center; overflow-wrap: normal; white-space: nowrap; min-width: 0; }
	/* r5c phone B2: a row never outgrows its panel; on a phone the author's name drops before the title shrinks below ~8ch */
	/* r5d AD B1: the fold list sits on fixed tracks (subgrid): id | title | #PR | author | age, each starting at one x on every row */
	.bp-fold { grid-template-columns: max-content minmax(0, 1fr) max-content 16px max-content; column-gap: 8px; }
	.bp-fold > .bp-one { display: grid; grid-column: 1 / -1; grid-template-columns: subgrid; column-gap: 8px; }
	.bp-pr { text-align: right; }
	.bp-age { text-align: right; }
	.build-pop:has(.bp-fold) { width: min(560px, calc(100vw - 32px)); }
	/* r5d AD B2: the sheet head is inset 16 like the fold sheet's; Close centres on the title line; the meta is the page's 12px meta */
	/* (r5d: .bp-head-sheet aligns to the top; see above) */
	.bp-head-sheet > [data-build-pop-title], .bp-head-sheet > .t-ui { padding-top: 12px; }
	.bp-head :global(.cid-meta) { font-size: 12px; line-height: 16px; }
	.bp-ttl { min-width: 0; flex: 1 1 auto; overflow: hidden; text-overflow: ellipsis; }
	/* the fold lists every folded build: a long fold scrolls inside the panel instead of hiding builds */
	.bp-fold { max-height: 336px; overflow-y: auto; }
	.bp-checks { display: flex; align-items: center; gap: 8px; padding: 8px 12px; border-top: 1px solid var(--k-line-subtle, var(--k-line)); }
	.bp-acts {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px 12px;
		padding: 8px 12px 4px;
		border-top: 1px solid var(--k-line-subtle, var(--k-line));
	}
	@media (max-width: 639.98px) {
		.bp-link { min-height: 44px; }
		.bp-one.bp-link { height: 44px; }
		.bp-fold { max-height: none; }
		.bp-row, .bp-more, .bp-checks, .bp-meta { padding-inline: 16px; }
		.bp-acts { padding-inline: 16px; }
		.bp-head { padding-inline: 16px; }
		.bp-head-sheet { padding: 4px 4px 0 16px; }
	}
</style>
