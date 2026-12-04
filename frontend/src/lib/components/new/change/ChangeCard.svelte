<script lang="ts">
	/**
	 * THE CHANGE CARD (r34 r4, BUILD-R4 / premium-changes mock) — the PR's own content: its commit(s) and the size of the change.
	 * Replaces the Commits card, whose "Builds" band listed the same places "Where it runs" lists (and said neither what a build was to the
	 * change nor that the places were already above). Now the builds live as "Where it runs" subheaders and this card holds only what is the
	 * CHANGE's: the commit rows (kind mark · title · author on line 2 · the mono sha right) and the rollup `1 commit · +39 −24 · 3 files`.
	 * REFERENCE: the Overview's commit rows (sha mono · title · Avatar + login); the mock's Change card for the rollup and row heights.
	 * The fixture carries a diffstat and a file COUNT but no file names, so there is no file list (nothing is invented); the count is in the rollup.
	 * change-strip r2 (owner 2026-11-12: "it doesn't show commit message or author"): every commit names its author with the face, the viewer's too ("(you)").
	 */
	import { CodeBranchOutline } from 'flowbite-svelte-icons';
	import Card from '$lib/components/Card.svelte';
	import ChangeKindMark from './ChangeKindMark.svelte';
	import Avatar from '$lib/components/Avatar.svelte';
	import StatusMark from '$lib/components/StatusMark.svelte';
	import BakeStatusIcon from '$lib/components/BakeStatusIcon.svelte';
	import { avatarSrc } from '../data';
	import { isViewer, plural } from '../change-view';
	import type { Commit } from './detail-model';
	import { href as toHref } from '$lib/paths';

	/** a commit row may also carry its own diffstat and the change page it links to (the App page's "In this release" reuses this card) */
	export type CardCommit = Commit & { add?: number | null; del?: number | null; href?: string | null };

	let { commits, stat = null, checkText = null, checkRow = null, reserve = false, title = 'Change', max = null, more = null, prTitle = null, omitAuthor = null, class: className = '' }: { commits: CardCommit[]; /** the card's title (default "Change") */ title?: string; /** cap the rows; the rest is `more` */ max?: number | null; /** the link that stands for the rows past `max` */ more?: { text: string; href: string } | null; /** change page `?opt=why`: the PR's title; a single commit that carries it draws as the short sha and its diffstat only (the title is the page's, the author the header's) */ prTitle?: string | null; /** change page `?opt=why`: an author the header already names; a commit by them does not repeat the face and name */ omitAuthor?: string | null; /** the range's size: additions / deletions when known, always the file count */ stat?: { add: number | null; del: number | null; files: number } | null; checkText?: string | null; /** ?opt=better: the PR's checks as a row (a mark + a neutral word) instead of text in the rollup */ checkRow?: { text: string; state: 'done' | 'failed' | 'checking' | 'none' } | null; /** ?opt=better: hold the card's height while the checks row and diffstat arrive (a bare card is a commit row + a checks row: 2 x 48px), so nothing moves after first paint */ reserve?: boolean; class?: string } = $props();
	const HEX = /^[0-9a-f]{7,40}$/;
	const lead = $derived(commits.length ? plural(commits.length, 'commit') : '');
	const tail = $derived([stat ? plural(stat.files, 'file') : '', checkText ?? ''].filter(Boolean).join(' · '));
	/* one commit named like the PR: its row is the sha and the size, nothing the page already says */
	const bare = $derived(!!prTitle && commits.length === 1 && (commits[0].title.trim() === prTitle.trim() || /^Release commit for build/.test(commits[0].title)));
</script>

<!-- Group's chrome (Card, padded false, divided rows), with the diffstat in GitHub's colours (owner 2026-11-12: "the diff +- lines is not colored") -->
<Card icon={CodeBranchOutline} {title} padded={false} class={className}>
	{#snippet rollup()}<span class="t-ui-sm tabular-nums text-fg-subtle" data-change-rollup>{#if bare}{[plural(1, 'commit'), tail].filter(Boolean).join(' · ')}{:else}{lead}{#if lead && stat?.add != null}{' · '}{/if}{#if stat?.add != null}<span class="text-fg-muted" data-diff-add>+{stat.add}</span>{' '}<span class="text-fg" data-diff-del>−{stat.del}</span>{/if}{#if tail}{' · '}{tail}{/if}{/if}</span>{/snippet}
	<ul class="divide-y divide-line-subtle {reserve && bare ? 'min-h-24' : ''}" data-change-list>
	{#each max ? commits.slice(0, max) : commits as k (k.sha + k.title)}
		{#if bare}
		{#if HEX.test(k.sha)}<!-- a build or version is never printed as the commit: with no commit hash the row is dropped and the rollup stays -->
		<li class="cc-bare relative flex min-h-[48px] items-center gap-3 px-4" data-commit={k.sha} data-commit-bare>
			<ChangeKindMark kind="commit" label="Commit" />
			<span class="t-code-sm text-fg-muted">{k.sha}</span>
			{#if k.author && k.author !== omitAuthor}<span class="t-meta inline-flex min-w-0 items-center gap-1.5 text-fg-muted" data-commit-author><Avatar name={k.author} src={avatarSrc(k.author)} size={16} /><span class="truncate">{k.author}</span></span>{/if}
			{#if stat?.add != null}<span class="t-meta ml-auto tabular-nums" data-diff-stat><span class="text-fg-muted" data-diff-add>+{stat.add}</span>{' '}<span class="text-fg" data-diff-del>−{stat.del}</span></span>{/if}
		</li>
		{/if}
		{:else}
		<li class="cc-row relative px-4 py-3" data-commit={k.sha}>
			<span class="cc-mark flex h-5 items-center justify-center"><ChangeKindMark kind="commit" label="Commit" /></span>
			<p class="cc-main t-body min-w-0 text-fg [overflow-wrap:anywhere]">{#if k.href}<a href={toHref(k.href)} class="hover:underline before:absolute before:inset-0" data-commit-link>{k.title}</a>{:else}{k.title}{/if}</p>
			{#if k.sha && (!prTitle || HEX.test(k.sha))}<span class="cc-id t-code-sm flex h-5 items-center whitespace-nowrap text-fg-subtle">{k.sha}</span>{/if}
			{#if k.author && k.author !== omitAuthor}<p class="cc-sub t-meta flex min-w-0 items-center gap-1.5 text-fg-subtle" data-commit-author><Avatar name={k.author} src={avatarSrc(k.author)} size={16} /><span class="min-w-0 break-words text-fg-muted">{k.author}</span>{#if isViewer(k.author)}<span>(you)</span>{/if}{#if k.add != null}<span class="ml-2 tabular-nums" data-commit-stat><span class="text-fg-muted">+{k.add}</span>{' '}<span class="text-fg">−{k.del}</span></span>{/if}</p>{/if}
		</li>
		{/if}
	{/each}
	{#if checkRow}
		<li class="flex min-h-[48px] items-center gap-3 px-4" data-check-row data-check-state={checkRow.state}>
			<span class="flex h-5 w-4 shrink-0 items-center justify-center">{#if checkRow.state === 'done'}<BakeStatusIcon bakeStatus="Succeeded" size="small" />{:else if checkRow.state === 'failed'}<StatusMark state="failed" />{:else if checkRow.state === 'checking'}<StatusMark state="checking" />{/if}</span>
			<span class="t-ui-sm text-fg-muted">{checkRow.text.charAt(0).toUpperCase() + checkRow.text.slice(1)}</span>
		</li>
	{/if}
	</ul>
	{#if more && max && commits.length > max}<a href={toHref(more.href)} class="nav-link t-ui-sm flex min-h-11 items-center border-t border-line-subtle px-4" data-commit-more>{more.text}</a>{/if}
</Card>

<style>
	.cc-row { display: grid; grid-template-columns: 16px minmax(0, 1fr) auto; column-gap: 12px; row-gap: 4px; align-items: start; }
	.cc-mark { grid-column: 1; } .cc-main { grid-column: 2; } .cc-id { grid-column: 3; justify-self: end; } .cc-sub { grid-column: 2; }
</style>
