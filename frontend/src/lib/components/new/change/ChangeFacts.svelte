<svelte:options runes={true} />

<script lang="ts">
	/**
	 * THE CHANGE PAGE'S SIDE COLUMN, ?side=c (Luka 2026-12-04 18:25: no pipeline here, "no idea what 1 of 7 means"; 18:34: "i hate tables.
	 * dull dull dull"). ROLE: what the main column does NOT show about the pull request itself, in ONE card, drawn as the film's side-card
	 * rows (Canary's Health checks: a 16px lead mark, a 14/500 subject, 13 muted meta, the drawing or the way out right), never a label:value sheet:
	 *   - who: the author's face, "opened it 2d ago, merged 1d later" (and by whom when it is someone else);
	 *   - size: +24 −6 beside its +/− proportion bar, the files and the commit into its base;
	 *   - checks: one 6px dot per check and the result in words, the row opens the checks on GitHub;
	 *   - delivery: an inline flow "Merged → first deploy 4h 30m → prod not yet" (figures, never a second pipeline drawing);
	 *   - builds: the app's glyph, "1 build carries it", the row opens the app's builds.
	 * WHY NEW: the old Summary printed the strip's counts again. BORROWS: Card + 47px header + rollup, the 6px dot (WaveMark), Avatar,
	 * AppGlyph, the film's thin bar (6px, radius 3), `.tap-zone` / `.tap-link`. Every count is spelled in words.
	 * DATA: GitHub's pulls/{n}. No reviewer list and no per-check names exist in the API, so neither is drawn (nothing invented).
	 */
	import Card from '$lib/components/Card.svelte';
	import WaveMark from '$lib/components/WaveMark.svelte';
	import Avatar from '$lib/components/Avatar.svelte';
	import AppGlyph from '$lib/components/AppGlyph.svelte';
	import { waveMark, type MarkSiteState } from '$lib/view-models/wave-mark';
	import { CodeBranchOutline, ClockOutline, CodePullRequestOutline, LayersOutline, CheckOutline } from 'flowbite-svelte-icons';
	import { plural } from '../change-view';
	import { avatarSrc, personName } from '../data';
	import { href as toHref } from '$lib/paths';

	let {
		isPr,
		author,
		mine = false,
		mergedBy,
		opened,
		openFor,
		sha,
		base,
		add,
		del,
		files,
		commits,
		checks,
		toFirst,
		prod,
		builds,
		appHref,
		appName
	}: {
		isPr: boolean;
		/** the author's login */
		author: string | null;
		/** the author is the viewer: the face stays, the name reads "You" */
		mine?: boolean;
		/** who merged it, only when not the author */
		mergedBy: string | null;
		/** "2d" (opened ago) */
		opened: string | null;
		/** opened → merged, "1d" */
		openFor: string | null;
		sha: string | null;
		base: string | null;
		add: number | null;
		del: number | null;
		files: number | null;
		commits: number;
		checks: { total: number; failed: number; state: 'success' | 'failure' | 'pending' | 'none'; href: string | null } | null;
		toFirst: string | null;
		/** prod as ONE truthful fact: reached (every prod place runs it healthy) with its lead time, failed, partly there, or not yet */
		prod: { kind: 'done'; lead: string | null } | { kind: 'failed' } | { kind: 'partial'; text: string } | { kind: 'pending'; text: string };
		builds: number;
		appHref: string | null;
		appName: string | null;
	} = $props();

	const total = $derived((add ?? 0) + (del ?? 0));
	const addPct = $derived(total ? Math.max(add ? 4 : 0, Math.min(add && del ? 96 : 100, Math.round(((add ?? 0) / total) * 100))) : 0);
	const MAX_CHECK_DOTS = 12;
	const checkDots = $derived.by((): MarkSiteState[] => {
		if (!checks || checks.total < 1) return [];
		const st: MarkSiteState = checks.state === 'pending' ? 'checking' : 'done';
		const n = Math.min(checks.total, MAX_CHECK_DOTS);
		const bad = Math.min(checks.failed, n);
		return [...Array(bad).fill('failed'), ...Array(n - bad).fill(st)];
	});
	const checkWords = $derived(!checks ? '' : checks.state === 'none' || checks.total < 1 ? 'No checks reported' : checks.state === 'failure' ? `${checks.failed} of ${plural(checks.total, 'check')} failing` : checks.state === 'pending' ? `${plural(checks.total, 'check')} running` : checks.total === 1 ? '1 check passing' : checks.total === 2 ? 'Both checks passing' : `All ${checks.total} checks passing`);
	const dot = (s: MarkSiteState, l: string) => waveMark([{ state: s }], l);
	const who = $derived(mine || !author ? 'You' : (personName(author) ?? author));
	const merger = $derived(mergedBy ? (personName(mergedBy) ?? mergedBy) : null);
	const buildWords = $derived(builds === 1 ? '1 build carries it' : `${builds} builds carry it`);
</script>

<Card icon={isPr ? CodePullRequestOutline : CodeBranchOutline} title={isPr ? 'Pull request' : 'Commit'} padded={false} class="cf-card" verdict={[plural(commits, 'commit'), files != null ? plural(files, 'file') : ''].filter(Boolean).join(' · ')}>
	<ul class="cf" data-side="c" data-change-list>
		<!-- who and how long it was open: a sentence beside a face -->
		{#if isPr && opened}
		<li class="cf-r" data-side-who>
			<span class="cf-m">{#if author}<Avatar name={personName(author) ?? author} src={avatarSrc(author)} size={16} />{/if}</span>
			<span class="cf-t"><span class="cf-s">{who}</span>{' '}<span class="cf-meta">opened it {opened} ago{#if openFor}, merged {openFor} later{/if}{#if merger} by {merger}{/if}</span></span>
		</li>
		{/if}
		<!-- size: the figure beside its bar, the files and the commit into its base as meta -->
		{#if add != null}
		<li class="cf-r" data-diff-stat>
			<span class="cf-m"><CodeBranchOutline class="h-4 w-4 text-fg-subtle" aria-hidden="true" /></span>
			<span class="cf-t"><span class="cf-s cf-num">+{add} −{del ?? 0}</span><span class="cf-meta">{' · '}{files != null ? plural(files, 'file') : ''}{#if sha}{files != null ? ' · ' : ''}<span class="cf-sha">{sha}</span>{#if base}{' '}into {base}{/if}{/if}</span></span>
			<span class="cf-bar" role="img" aria-label="{add} lines added, {del ?? 0} removed"><span class="cf-add" style="width: {addPct}%"></span>{#if del}<span class="cf-del"></span>{/if}</span>
		</li>
		{/if}
		<!-- checks: one dot per check, the result in words; the row opens them on GitHub -->
		{#if checks}
		<li class="cf-r {checks.href ? 'tap-zone' : ''}" data-check-row data-check-state={checks.state}>
			<span class="cf-m"><CheckOutline class="h-4 w-4 text-fg-subtle" aria-hidden="true" /></span>
			<span class="cf-t">{#if checks.href}<a class="tap-link cf-s" href={checks.href} target="_blank" rel="noopener noreferrer" data-link="side-checks">{checkWords}</a>{:else}<span class="cf-s">{checkWords}</span>{/if}</span>
			{#if checkDots.length}<span class="cf-dots" aria-hidden="true">{#each checkDots as s, i (i)}<WaveMark mark={dot(s, '')} />{/each}{#if checks.total > MAX_CHECK_DOTS}<span class="cf-more">+{checks.total - MAX_CHECK_DOTS}</span>{/if}</span>{/if}
			{#if checks.href}<span class="cf-go" aria-hidden="true">↗</span>{/if}
		</li>
		{/if}
		<!-- delivery: an inline flow of figures -->
		<li class="cf-r" data-side-timing>
			<span class="cf-m"><ClockOutline class="h-4 w-4 text-fg-subtle" aria-hidden="true" /></span>
			<span class="cf-t cf-flow">
				<span class="cf-meta">Merged</span><span class="cf-ar" aria-hidden="true">→</span><span class="cf-meta">first deploy&nbsp;</span>{#if toFirst}<span class="cf-s cf-num" data-summary-first>{toFirst}</span>{:else}<span class="cf-pend" data-pending>not yet</span>{/if}<span class="cf-ar" aria-hidden="true">→</span><span class="cf-meta">prod&nbsp;</span>{#if prod.kind === 'done'}{#if prod.lead}<span class="cf-s cf-num" data-summary-lead>{prod.lead}</span>{:else}<span class="cf-s">reached</span>{/if}{:else if prod.kind === 'failed'}<span class="cf-fail"><WaveMark mark={dot('failed', 'Prod failed')} /><span class="cf-s">failed</span></span>{:else if prod.kind === 'partial'}<span class="cf-s" data-side-prod>{prod.text}</span>{:else}<span class="cf-pend" data-pending>{prod.text}</span>{/if}
			</span>
		</li>
		<!-- builds: the way to the app's builds -->
		{#if builds && appHref && appName}
		<li class="cf-r tap-zone" data-summary-builds>
			<span class="cf-m"><AppGlyph name={appName} size={20} /></span>
			<span class="cf-t"><a class="tap-link cf-s" href={toHref(appHref)} data-link="side-builds">{buildWords}</a><span class="cf-meta">{' · '}builds of {appName}</span></span>
			<span class="cf-go" aria-hidden="true">›</span>
		</li>
		{:else if builds}
		<li class="cf-r" data-summary-builds><span class="cf-m"><LayersOutline class="h-4 w-4 text-fg-subtle" aria-hidden="true" /></span><span class="cf-t"><span class="cf-s">{buildWords}</span></span></li>
		{/if}
	</ul>
</Card>

<style>
	.cf { margin: 0; padding: 0; list-style: none; }
	/* the film's side-card row: 48 tall, a 16px lead mark at x 16, the text from x 44, the drawing or the way out right */
	.cf-r { position: relative; display: flex; min-height: 48px; align-items: center; gap: 12px; padding: 8px 16px; }
	.cf-r + .cf-r { border-top: 1px solid var(--k-line-subtle); }
	.cf-m { display: flex; width: 20px; /* the 20 app glyph (16 is retired: two letters do not fit); a 16 mark centres in it */ flex: none; align-items: center; justify-content: center; }
	.cf-t { min-width: 0; flex: 1; font-size: 13px; line-height: 20px; color: var(--k-fg-muted); }
	.cf-s { font-size: 14px; line-height: 20px; font-weight: 500; color: var(--k-fg); }
	.cf-meta { font-size: 13px; line-height: 20px; color: var(--k-fg-muted); }
	.cf-num { font-variant-numeric: tabular-nums; white-space: nowrap; }
	.cf-pend { font-size: 13px; line-height: 20px; color: var(--k-fg-subtle); }
	.cf-sha { font-family: var(--font-mono, ui-monospace, monospace); font-size: 12px; color: var(--k-fg-muted); }
	.cf-flow { display: flex; flex-wrap: wrap; align-items: baseline; row-gap: 2px; }
	.cf-ar { margin: 0 8px; color: var(--k-fg-subtle); }
	.cf-fail { display: inline-flex; align-items: center; align-self: center; }
	/* the film's thin bar: a 6px track, additions then deletions (GitHub's diff colours as marks, never as text) */
	.cf-bar { display: flex; width: 80px; height: 6px; flex: none; overflow: hidden; border-radius: 3px; background: var(--k-line-subtle); }
	.cf-add { height: 100%; background: var(--k-success-solid); }
	.cf-del { flex: 1; height: 100%; margin-left: 2px; background: var(--k-danger-solid); }
	.cf-dots { display: inline-flex; flex: none; align-items: center; }
	.cf-more { margin-left: 2px; font-size: 12px; line-height: 16px; font-weight: 500; color: var(--k-fg-muted); }
	.cf-go { flex: none; font-size: 14px; color: var(--k-fg-subtle); }
	.cf .tap-link:hover { text-decoration: underline; }
</style>
