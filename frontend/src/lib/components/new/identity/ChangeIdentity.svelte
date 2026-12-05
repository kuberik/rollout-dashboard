<svelte:options runes={true} />

<script lang="ts">
	/**
	 * CHANGE IDENTITY: a change is spelled ONE way on every page (Luka 2026-12-04: "we don't have a consistent choice whether to display
	 * user's github icon, or PR number ..."). The title, then ONE meta line in ONE order:
	 *   app · #PR (sans, links to the PR; a short mono sha only for a direct commit) · author (avatar + name)
	 * The author is left out where it is the viewer ("Your changes": pass `author={null}`); the app is left out on a page that IS the app
	 * (`app={null}`). A version never stands here (rollout and app pages carry it in their own column).
	 *
	 * ROLE: the "what changed" cell of every change row and the change page's header meta. Why not each page's own markup: five pages
	 * printed five orders (sha · title · author inline on Home, repo + mono #PR on /changes, #PR glued in front of the title on the app
	 * page, versions under the title on /activity). Proportions: the film's row (14/500 title, 13 meta), Linear's issue row (title over
	 * a muted identifier line).
	 *
	 * layout 'stack': title over meta (a list row). 'inline': title then meta on one line (a one-line ledger row, the app page's builds).
	 * 'meta': the meta line alone (the change page, whose title is the page title).
	 */
	import type { Snippet } from 'svelte';
	import Avatar from '$lib/components/Avatar.svelte';
	import { avatarSrc, isViewer, personName } from '$lib/components/new/data';
	import { pretty } from '$lib/components/home/depot/depot-data';
	import type { ChangeRef } from './identity';
	let {
		title = null,
		href = null,
		tapLink = false,
		app = null,
		ref = null,
		author = null,
		viewerAsYou = true,
		layout = 'stack',
		strong = false,
		lead,
		appMore,
		tail,
		class: className = ''
	}: {
		title?: string | null;
		/** the change page (the title is the link) */
		href?: string | null;
		/** the title is the host row's one `.tap-link` (the row is a `.tap-zone`) */
		tapLink?: boolean;
		app?: string | null;
		ref?: ChangeRef | null;
		/** the author's GitHub login; null where the author is the viewer or unknown */
		author?: string | null;
		/** false in a list that mixes authors (/changes ?opt=all, Luka 2026-12-04 14:31): the viewer is spelled like anyone, as GitHub lists your own PRs */
		viewerAsYou?: boolean;
		layout?: 'stack' | 'inline' | 'meta';
		/** 14/600 title (a spotlight's one change); rows are 14/500 */
		strong?: boolean;
		/** meta items before the app (the change page's AppIdentity) */
		lead?: Snippet;
		/** right after the app, inside its item: "+3" for a change that ships more services than the one named (serviceOf) */
		appMore?: Snippet;
		/** meta items after the author ("4 services", "no release source") */
		tail?: Snippet;
		class?: string;
	} = $props();
	/* a person is spelled by name; the viewer is "you" (as History and the change card say it), never a login */
	/* outside a "you" list the viewer is spelled like anyone, by display name (AD opts r2 #2: "danielreed" beside "Tom Becker") */
	const who = $derived(author ? (isViewer(author) ? (viewerAsYou ? 'you' : (pretty(author) ?? author)) : (personName(author) ?? author)) : null);
</script>

{#snippet meta()}
	<span class="cid-mw"><span class="cid-meta" data-change-meta>
		{#if lead}{@render lead()}{/if}
		<!-- the service and its #PR are one unit (coordinator 2026-12-04, "#32" alone on a phone's third line): they never part, and when room
		     runs out the service name truncates, never the #PR or the +N -->
		{#if app || ref}<span class="cid-pair">
		{#if app}<span class="cid-item cid-app" data-meta-app><span class="cid-app-n">{app}</span>{#if appMore}<span class="cid-more">{@render appMore()}</span>{/if}</span>{/if}
		{#if ref}<span class="cid-item" data-meta-ref={ref.kind}>{#if ref.href}<a href={ref.href} target="_blank" rel="noopener noreferrer" class="cid-ref" class:cid-sha={ref.kind === 'sha'} title={ref.kind === 'pr' ? `Pull request ${ref.label} on GitHub` : `Commit ${ref.label} on GitHub`}>{ref.label}</a>{:else}<span class="cid-ref" class:cid-sha={ref.kind === 'sha'}>{ref.label}</span>{/if}</span>{/if}
		</span>{/if}
		{#if who && author}<span class="cid-item" data-meta-author={author}><span class="cid-who" title={who}><Avatar name={who} src={avatarSrc(author)} size={16} /><span class="cid-who-n">{who}</span></span></span>{/if}
		{#if tail}{@render tail()}{/if}
	</span></span>
{/snippet}

<span class="cid cid-l-{layout} {className}" data-change-identity>
	{#if layout !== 'meta' && title}
		{#if href}<a {href} class="cid-title" class:tap-link={tapLink} class:cid-strong={strong} title={title}>{title}</a>{:else}<span class="cid-title" class:cid-strong={strong}>{title}</span>{/if}
	{/if}
	{@render meta()}
</span>

<style>
	.cid { display: flex; min-width: 0; }
	.cid-l-stack { flex-direction: column; gap: 2px; }
	.cid-l-inline { align-items: baseline; gap: 12px; }
	.cid-title { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 14px; line-height: 20px; font-weight: 500; color: var(--k-fg); }
	.cid-l-inline .cid-title { flex: 0 1 auto; }
	.cid-strong { font-weight: 600; }
	.cid-meta { display: flex; align-items: center; flex-wrap: nowrap; overflow: hidden; min-width: 0; font-size: 13px; line-height: 18px; color: var(--k-fg-muted); white-space: nowrap; }
	.cid-l-inline .cid-meta, .cid-l-inline .cid-mw { flex: none; }
	/* the change page's header meta wraps rather than lose the author */
	.cid-mw { display: flex; min-width: 0; }
	/* the change page's header meta wraps rather than lose the author; on a phone every meta line wraps rather than clip mid-word.
	   A wrapped line never starts with "·": every item carries its 16px separator in front, the line is pulled 16px left and the
	   wrapper clips what lands left of its edge (clip-path, so focus rings above/below still show). */
	.cid-l-meta .cid-mw { clip-path: inset(-8px -8px -8px 0); }
	.cid-l-meta .cid-meta { flex-wrap: wrap; row-gap: 4px; overflow: visible; white-space: normal; margin-left: -16px; }
	.cid-l-meta .cid-meta :global(> *)::before { content: '·'; display: inline-block; width: 16px; text-align: center; color: var(--k-fg-disabled); }
	@media (max-width: 639.98px) {
		.cid-l-stack .cid-mw { clip-path: inset(-8px -8px -8px 0); }
		/* ONE meta line on a phone too (FILM-BAR §9; AD landed r1: the author fell to a third line): the service truncates first, then the
		   author's name; the #PR never (cid-pair) */
		.cid-l-stack .cid-meta { flex-wrap: nowrap; overflow: hidden; white-space: nowrap; margin-left: -16px; }
		/* the person never shrinks (AD landed r2: the avatar was cut 4.5px); only the service gives way */
		.cid-l-stack .cid-meta > :global([data-meta-author]) { flex: none; }
		/* no separator dot ever shrinks */
		.cid-l-stack .cid-meta :global(*)::before { flex: none; }
		.cid-l-stack .cid-meta :global(.cid-who) { min-width: 0; }
		/* a narrow meta (a list row's ~160px on a phone) cannot hold service, #PR and a name: there the person is their avatar (initial; the
		   name in its title). A wide one (the Spotlight's) keeps the name. */
		.cid-l-stack .cid-mw { container-type: inline-size; }
		@container (max-width: 239.98px) {
			.cid-meta :global(.cid-who-n) { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
		}
		.cid-l-stack .cid-meta :global(> *)::before { content: '·'; display: inline-block; width: 16px; margin: 0; text-align: center; color: var(--k-fg-disabled); }
	}
	.cid-meta :global(> *) { flex: none; }
	/* the one separator, a subtle middle dot between items, drawn by CSS so no call site types "·" */
	.cid-meta :global(> * + *)::before { content: '·'; display: inline-block; width: 16px; text-align: center; color: var(--k-fg-disabled); }
	.cid-item { display: inline-flex; align-items: center; min-width: 0; }
	.cid-app { color: var(--k-fg-muted); }
	/* service + ref: one nowrap unit that may shrink; only the service name gives way (ellipsis) */
	.cid-meta > .cid-pair { display: inline-flex; align-items: center; flex: 0 1 auto; min-width: 0; max-width: 100%; white-space: nowrap; }
	.cid-pair > :global(* + *)::before { content: '·'; display: inline-block; width: 16px; text-align: center; color: var(--k-fg-disabled); }
	.cid-pair > .cid-app { flex: 0 1 auto; }
	.cid-pair > :global([data-meta-ref]) { flex: none; }
	.cid-app-n { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.cid-more { margin-left: 4px; color: var(--k-fg-subtle); font-variant-numeric: tabular-nums; }
	.cid-ref { position: relative; z-index: 1; color: var(--k-fg-muted); font-variant-numeric: tabular-nums; }
	a.cid-ref:hover { color: var(--k-fg); text-decoration: underline; }
	.cid-sha { font-family: var(--font-mono, ui-monospace, monospace); font-size: 12px; }
	.cid-who { display: inline-flex; align-items: center; gap: 6px; color: var(--k-fg-muted); }
	.cid-who-n { white-space: nowrap; }
	.cid-meta :global(a:focus-visible) { outline: 2px solid var(--focus-ring-color); outline-offset: 1px; border-radius: 4px; }
</style>
