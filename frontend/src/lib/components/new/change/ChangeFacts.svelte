<svelte:options runes={true} />

<script lang="ts">
	/**
	 * THE CHANGE PAGE'S SIDE COLUMN, ?side=c (Luka 2026-12-04 18:25: "weird to put horizontal pipeline here. we also already have vertical
	 * pipeline in the left part? i also have no idea what 1 of 7 means"). ROLE: what the main column does NOT show, about the PULL REQUEST
	 * itself: its size (drawn as a +/− proportion bar), its commit and base, how long it was open, its CI checks (one dot per check), how long
	 * delivery took (plain labelled figures, never a second pipeline), and where to go next. Where it runs is the main column's alone.
	 * WHY NEW: the old Summary printed the strip's counts again; nothing in the product drew a PR's own facts. BORROWS: Card + 47px header +
	 * rollup, the 6px state dot (WaveMark), the film's thin bar (Canary's traffic bar: 6px, radius 3, track + fill), `.nav-link`. Every
	 * count is spelled in words ("1 check passing", never a bare "1 of 1"). Labels 13 muted, values 14/500 ink, rows 40.
	 * DATA: GitHub's pulls/{n} (openedAt, base, additions/deletions, changedFiles, checks total/failed). The API carries no reviewer list
	 * and no per-check names, so neither is drawn (nothing invented).
	 */
	import Card from '$lib/components/Card.svelte';
	import WaveMark from '$lib/components/WaveMark.svelte';
	import { waveMark, type MarkSiteState } from '$lib/view-models/wave-mark';
	import { CodeBranchOutline, ClockOutline, ArrowUpRightFromSquareOutline, GithubSolid } from 'flowbite-svelte-icons';
	import { plural } from '../change-view';
	import AppGlyph from '$lib/components/AppGlyph.svelte';
	import { href as toHref } from '$lib/paths';

	let {
		sha,
		base,
		add,
		del,
		files,
		commits,
		openFor,
		checks,
		toFirst,
		firstToProd,
		lead,
		pendingProd,
		builds,
		prHref,
		prLabel,
		appHref,
		appName
	}: {
		sha: string | null;
		base: string | null;
		add: number | null;
		del: number | null;
		files: number | null;
		commits: number;
		/** opened → merged, "1d 18h"; null for a direct commit */
		openFor: string | null;
		checks: { total: number; failed: number; state: 'success' | 'failure' | 'pending' | 'none'; href: string | null } | null;
		toFirst: string | null;
		firstToProd: string | null;
		lead: string | null;
		pendingProd: string;
		builds: number;
		prHref: string | null;
		prLabel: string;
		appHref: string | null;
		appName: string | null;
	} = $props();

	const total = $derived((add ?? 0) + (del ?? 0));
	/* the bar: additions then deletions, proportional, never thinner than 2px for a side that exists */
	const addPct = $derived(total ? Math.max(add ? 4 : 0, Math.min(add && del ? 96 : 100, Math.round(((add ?? 0) / total) * 100))) : 0);
	const MAX_CHECK_DOTS = 12;
	const checkDots = $derived.by((): MarkSiteState[] => {
		if (!checks || checks.total < 1) return [];
		const st: MarkSiteState = checks.state === 'pending' ? 'checking' : 'done';
		const n = Math.min(checks.total, MAX_CHECK_DOTS);
		const bad = Math.min(checks.failed, n);
		return [...Array(bad).fill('failed'), ...Array(n - bad).fill(st)];
	});
	const checkWords = $derived(!checks ? '' : checks.state === 'none' || checks.total < 1 ? 'No checks reported' : checks.state === 'failure' ? `${checks.failed} of ${plural(checks.total, 'check')} failing` : checks.state === 'pending' ? `${plural(checks.total, 'check')} running` : checks.total === 1 ? '1 check passing' : `All ${checks.total} checks passing`);
	const dot = (s: MarkSiteState, l: string) => waveMark([{ state: s }], l);
</script>

<!-- 1. the pull request's own facts -->
<Card icon={CodeBranchOutline} title="Change" padded={false} class="cf-card" verdict={[plural(commits, 'commit'), files != null ? plural(files, 'file') : ''].filter(Boolean).join(' · ')}>
	<dl class="cf" data-side="c" data-change-list>
		{#if add != null}
		<div class="cf-row" data-diff-stat><dt>Size</dt><dd><span class="cf-bar" role="img" aria-label="{add} lines added, {del ?? 0} removed"><span class="cf-add" style="width: {addPct}%"></span>{#if del}<span class="cf-del"></span>{/if}</span><span class="cf-v cf-num"><span data-diff-add>+{add}</span>{' '}<span data-diff-del>−{del ?? 0}</span></span></dd></div>
		{/if}
		{#if sha}<div class="cf-row" data-commit={sha}><dt>{base ? `Merged into ${base}` : 'Commit'}</dt><dd><span class="cf-sha">{sha}</span></dd></div>{/if}
		{#if openFor}<div class="cf-row" data-open-for><dt>Open before merge</dt><dd><span class="cf-v cf-num">{openFor}</span></dd></div>{/if}
		{#if checks}
		<div class="cf-row" data-check-row data-check-state={checks.state}><dt>Checks</dt><dd>{#if checkDots.length}<span class="cf-dots">{#each checkDots as s, i (i)}<WaveMark mark={dot(s, s === 'failed' ? 'Check failing' : 'Check')} />{/each}{#if checks.total > MAX_CHECK_DOTS}<span class="cf-more">+{checks.total - MAX_CHECK_DOTS}</span>{/if}</span>{/if}<span class="cf-v">{checkWords}</span></dd></div>
		{/if}
	</dl>
</Card>

<!-- 2. how long delivery took: plain labelled figures (the main column draws WHERE; this says HOW LONG) -->
<Card icon={ClockOutline} title="Timing" padded={false} class="cf-card">
	<dl class="cf" data-side-timing>
		<div class="cf-row" data-summary-first><dt>Merged → first deploy</dt><dd>{#if toFirst}<span class="cf-v cf-num" data-summary-value>{toFirst}</span>{:else}<span class="cf-pend" data-pending>not yet</span>{/if}</dd></div>
		<div class="cf-row" data-summary-toprod><dt>First deploy → prod</dt><dd>{#if firstToProd}<span class="cf-v cf-num" data-summary-value>{firstToProd}</span>{:else}<span class="cf-pend" data-pending>{pendingProd}</span>{/if}</dd></div>
		{#if lead}<div class="cf-row" data-summary-lead><dt>Merged → prod</dt><dd><span class="cf-v cf-num" data-summary-value>{lead}</span></dd></div>{/if}
		{#if builds}<div class="cf-row" data-summary-builds><dt>Builds carrying it</dt><dd><span class="cf-v cf-num" data-summary-value>{plural(builds, 'build')}</span></dd></div>{/if}
	</dl>
</Card>

<!-- 3. where to go next -->
{#if prHref || appHref}
<Card icon={ArrowUpRightFromSquareOutline} title="Links" padded={false} class="cf-card">
	<ul class="cf" data-side-links>
		{#if prHref}<li class="cf-row"><a class="nav-link cf-link" href={prHref} target="_blank" rel="noopener noreferrer" data-link="side-pr"><GithubSolid class="h-4 w-4" aria-hidden="true" />{prLabel}<span aria-hidden="true">↗</span></a></li>{/if}
		{#if appHref && appName}<li class="cf-row"><a class="nav-link cf-link" href={toHref(appHref)} data-link="side-builds"><AppGlyph name={appName} size={16} />Builds of {appName}<span aria-hidden="true">›</span></a></li>{/if}
	</ul>
</Card>
{/if}

<style>
	.cf { margin: 0; padding: 0; list-style: none; }
	.cf-row { display: flex; min-height: 40px; align-items: center; justify-content: space-between; gap: 12px; padding: 0 16px; }
	.cf-row + .cf-row { border-top: 1px solid var(--k-line-subtle); }
	.cf-row dt { flex: none; font-size: 13px; line-height: 18px; font-weight: 400; color: var(--k-fg-muted); white-space: nowrap; }
	.cf-row dd { display: flex; min-width: 0; align-items: center; justify-content: flex-end; gap: 12px; margin: 0; }
	.cf-v { font-size: 14px; line-height: 20px; font-weight: 500; color: var(--k-fg); white-space: nowrap; }
	.cf-num { font-variant-numeric: tabular-nums; }
	.cf-num [data-diff-add] { color: var(--k-fg-muted); }
	.cf-pend { font-size: 13px; line-height: 18px; color: var(--k-fg-subtle); white-space: nowrap; }
	.cf-sha { font-family: var(--font-mono, ui-monospace, monospace); font-size: 13px; line-height: 20px; color: var(--k-fg); }
	/* the film's thin bar: a 6px track, the additions in the success solid, the deletions in the danger solid (GitHub's diff colours, marks not text) */
	.cf-bar { display: flex; width: 96px; height: 6px; overflow: hidden; border-radius: 3px; background: var(--k-line-subtle); }
	.cf-add { height: 100%; background: var(--k-success-solid); }
	.cf-del { flex: 1; height: 100%; margin-left: 2px; background: var(--k-danger-solid); }
	.cf-dots { display: inline-flex; align-items: center; }
	.cf-more { margin-left: 2px; font-size: 12px; line-height: 16px; font-weight: 500; color: var(--k-fg-muted); }
	.cf-link { display: inline-flex; min-height: 40px; align-items: center; gap: 8px; }
</style>
