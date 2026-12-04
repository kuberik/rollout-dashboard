<script lang="ts">
	/**
	 * r34 v2 CD r2 — THE CHANGE DETAIL PAGE (/changes/<slug>), built from the objects the Changes list and the rollout tabs draw.
	 *
	 * "Where has my change got to, where is it failing or waiting, and what happened to it on the way?"
	 * ONE MODEL (S1): strip, statement, Places, counts and History read data.ts' placesOfChange / historyOfChange / regionStates /
	 * runsIn / heldBehind / changeCommits and change-view's facts — the same helpers the Folio on /changes reads.
	 * REFERENCES: header = the tabs' PageHeader (crumb · 24 title · meta with the merge facts · 36px buttons beside the H1);
	 * strip = PromotionLane's tiles one size up (ChangeStrip); statement = the Overview's failure banner (AlertPanel unwrapped, the
	 * check by FailedCheckLine, ONE primary "Roll back to <build>", Open rollout); Places = Rollouts' rows keyed by place with the
	 * Slipway hung under the lead (open in EVERY state); Commits = the Overview's commit rows; rail = HoldingCard + the PR's life
	 * on History's spine + How it's going.
	 * NEW BY DESIGN: the crumb row (no shell crumb exists for a change yet), the at-rest open panel, the spine's event rows.
	 * v2 r3: counts are the CHANGE's (`changeProd`, shared with the Folio), the opened object is ChangeSlipway (the change's own build
	 * and the tab's commit of it), the spine is scenario-masked and keeps every later deploy of a place that was rolled back, waiting
	 * events of one build collapse to one, the header actions drop under the title below lg (`data-desktop-only`).
	 * v2 r4: ONE count with a unit (`countLine`, in the header; Places and History carry no second denominator), every place row is the
	 * tab's current deploy, a place the change does not reach is listed "Not affected", the waits of one build fold into ONE approval row
	 * (chips per region, one Approve), a wait's statement is the tab's held banner with its action, the strip is the tab's 28px chips,
	 * and below 640 every item is its short form (owner 2026-11-02 §5). NEW BY DESIGN: the folded approval row (the Needs-you pattern
	 * with chips, drawn on the Places row's tracks) and the not-affected row.
	 * v2 r5 (AD r4 not signed): the wait banner is the TAB's held banner (held hue: AlertPanel `pinned` + HeldGlyph) with ONE button, and a
	 * button that only navigates says so ("Review approval ↗", never "Approve"); the statement on a phone is title + one cause line + ONE button
	 * row (everything else behind "Details", `data-statement-details`); the count sits in the strip row (states only below 640); Open PR / CI checks
	 * are header-row links below lg; the header carries the lead row's facts (20 mono build, diffstat, commit author); counts read the rows'
	 * states ("2 live · 1 checking"); one `reserve` for the card's rows from the VISIBLE actions (ages share one right track).
	 * Words are the tab's only. The viewer's own face never sits on their own change ("yours").
	 */
	import { hueInk } from '$lib/view-models/state-tone';
	import Card from '$lib/components/Card.svelte';
	import FailureDetails from '$lib/components/FailureDetails.svelte';
	import { stagesOf } from '../stages/stages-model';
	import { approveAct } from '../approvals.svelte';
	import PageHeader from '$lib/components/PageHeader.svelte';
	import StatementBanner from '$lib/components/StatementBanner.svelte';
	import type { Act } from '$lib/components/ActRow.svelte';
	import { failureActs } from '$lib/view-models/failure-actions';
	import Avatar from '$lib/components/Avatar.svelte';
	import ChangeIdentity from '../identity/ChangeIdentity.svelte';
	import AppIdentity from '../identity/AppIdentity.svelte';
	import { changeRef, repoName } from '../identity/identity';
	import StatusMark from '$lib/components/StatusMark.svelte';
	import { ChartLineUpOutline, UndoOutline, GithubSolid, RefreshOutline, CheckOutline } from 'flowbite-svelte-icons';
	import HoldingCard from '../HoldingCard.svelte';
	import ChangeStrip from './ChangeStrip.svelte';
	import ChangeCard from './ChangeCard.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import ChangeHistory from './ChangeHistory.svelte';
	import { heldCauses, waitClock, changeTruth, approvalTarget, ago, avatarSrc, rollbackOwnedReason, noReleasesApp, personName, type TChange, type HomeState } from '../data';
	import { actionHref, retryActionHref, rowAction, holdWord } from '../rollout-view';
	import { isViewer, plural } from '../change-view';
	import { failedWord } from '../state-words';
	import { changeKeyOf, stageKeyOf, STATE_WORD, type StateKey } from '$lib/view-models/app-state-word';
	import ChangeWhere from './ChangeWhere.svelte';
	import ChangeJourney from './ChangeJourney.svelte';
	import { whereOf, journeyOf, rollbackOf } from './where-model';
	import Banner from '$lib/components/Banner.svelte';
	import { bannerAnatomy } from '$lib/view-models/banner-anatomy';
	import { measuredOf } from '$lib/view-models/health-failures';
	import { failingNowAt, failureReason } from '$lib/components/new/data';
	import { page } from '$app/state';
	import { heldAnatomy, holdOfCause, whereOfRows, withApps } from '../app/banner-kind';
	import { whereWords } from './where-words';
	import { tierRank } from '$lib/view-models/sites-waves';
	import { changeCommits } from '../data';
	import { classified, statementOf, holdsOf, failureBannerOf, rollbackTo, commitsOf, spineOf, headFacts, howFacts, summaryInk, statOf, type Place } from './detail-model';

	let { change: c, scenario = 'incident', checks = null, lean: leanOpt = false, why = false }: { change: TChange; scenario?: HomeState; checks?: { text: string; href: string | null } | null; /** r5 `?opt=lean` (AD r5 trim, needs Luka's OK): the Summary drops the two counts the strip already draws */ lean?: boolean; /** change-page-why `?opt=why` (needs Luka's OK): the page rebuilt from CHANGE-PAGE-WHY.md: "Where it runs" is the focal card, Journey / Change / Holding beside it; the strip, History and Summary are not drawn (REMOVALS, shown before/after) */ why?: boolean } = $props();
	const lean = $derived(leanOpt);

	const causes = $derived(heldCauses(scenario));
	const cl = $derived(classified(c, scenario));
	const places = $derived(cl.places);
	const st = $derived(statementOf(c, places, cl.all));
	const lead = $derived(st.lead ?? places[0] ?? null);
	const cm = $derived(commitsOf(c, scenario, lead));
	const events = $derived(spineOf(c, scenario, places));
	const failed = $derived(places.filter((p) => p.kind === 'failed'));
	const holds = $derived(holdsOf(causes, places));
	const slugParts = $derived((c.changeHref ?? '').split('/').filter(Boolean));
	const ref = $derived(c.prNumber != null ? `#${c.prNumber}` : (c.refLabel ?? ''));
	const ext = $derived(c.prHref ?? c.commitHref);
	/* identity (exp/identity): the meta line's ref and app, worked out by the one rule every list uses */
	const idApp = $derived(c.apps.length === 1 ? c.apps[0] : repoName(c.repo));
	/* the change page is the one place the repo always shows: owner/repo from the change's own address (github.com/<owner>/<repo>/…) */
	const idRepo = $derived(slugParts[1] === 'github.com' && slugParts[2] && slugParts[3] ? `${slugParts[2]}/${slugParts[3]}` : c.repo);
	const headRef = $derived(changeRef({ prNumber: c.prNumber, prHref: c.prHref, commitHref: c.commitHref, ref: c.refLabel, repo: idRepo }));
	const mine = $derived(isViewer(c.author));
	const multiApp = $derived(c.apps.length > 1);
	const fr = $derived(st.kind === 'failed' ? lead?.row?.failure ?? null : null);
	const fb = $derived(failureBannerOf(fr as never));
	const check = $derived(fb?.check ?? null);
	/* changedetail-8 CD3: the banner is the tab's one cause line + age; the ids and the PR live in the pane's dl (Build / Last healthy / Newer builds) */
	/* change-page-why: a failure across several services names how many (the rows name which), never a run of regions that drops the apps */
	const failApps = $derived(why ? new Set(places.filter((p) => p.kind === 'failed').map((p) => p.app)).size : 0);
	const head = $derived(headFacts(c, lead, scenario));
	/* ONE approval row per build and cause: the places that wait for the same build (five regions of one app) fold into the first, with a chip each (CE12) */
	const rows = $derived.by(() => {
		const out: { p: Place; also: Place[] }[] = [];
		for (const p of places) {
			const k = p.kind === 'waiting' ? out.find((r) => r.p.kind === 'waiting' && r.p.build === p.build && r.p.row?.group === p.row?.group && r.p.app === p.app) : null;
			if (k) k.also.push(p); else out.push({ p, also: [] });
		}
		return out;
	});
	const approve = $derived(st.kind === 'waiting' && lead?.row ? rowAction(lead.row) : null);
	/* the action track exists only when a row SHOWS an action: the open lead's lives in the statement, a folded row's is its first row's (ages end at one x, CF6) */
	const leadOpen = $derived(st.kind === 'failed' || st.kind === 'waiting' || st.kind === 'held');
	const reserve = $derived(rows.some((r, i) => (i > 0 || !leadOpen) && !!r.p.row && !!rowAction(r.p.row)));
	/* CE5: people with roles. The commit in focus names its author; the change's author merged it. A build's "Release commit" is no person's PR. */
	/* identity r1: a direct commit has one person, the change's author (no "merged by": nothing was merged) */
	const commitBy = $derived(c.prNumber != null && cm.commits[0] && !/^Release commit for build/.test(cm.commits[0].title) ? cm.commits[0].author : null);
	const mergedBy = $derived(!mine && !!commitBy && !!c.author && commitBy !== c.author);
	const people = $derived(mine ? 'yours' : commitBy && c.author && commitBy !== c.author ? `by ${commitBy} · merged by ${c.author}` : c.author ? `by ${c.author}` : '');
	const byWho = $derived(mine ? null : commitBy && c.author && commitBy !== c.author ? commitBy : (c.author ?? null));
	const back = $derived(rollbackTo(st.kind === 'failed' ? lead : null));
	const backHref = $derived(lead?.row?.action?.kind === 'rollback' ? actionHref(lead.row.action) : lead ? `${lead.href}?action=rollback` : null);
	/* a check line that says "passing" while the change fails in production would be a lie: only the link survives a failure */
	const checkText = $derived(checks && !checks.href && !failed.length ? checks.text : null);
	/* r5 sidebars (Luka 2026-11-30: "change page the same" - the side cards were good): the Summary card's facts, restored from before da72c4d5b */
	const noReleases = $derived(c.apps.length > 0 && c.apps.every((a) => !!noReleasesApp(a)) ? noReleasesApp(c.apps[0]) : undefined);
	const how = $derived(howFacts(c, places, cl.all, events));
	const stg = $derived(stagesOf({ kind: 'change', change: c }, scenario));
	const reach = $derived(stg.rollup);
	/* production counts a FINISHED deploy (checking / deploying has not reached it yet) */
	const prodPl = $derived(stg.lanes.flatMap((l) => l.cells.flatMap((x) => x?.places ?? [])).filter((p) => p.tier === 'prod' && p.state !== 'notaffected' && p.state !== 'replaced'));
	const prodDone = $derived(prodPl.filter((p) => p.state === 'deployed').length);
	const carrying = $derived(new Set(places.filter((p) => p.kind === 'running' || p.kind === 'failed').map((p) => p.current).filter(Boolean)).size);
	/* change-page-why: the focal card's model and the four milestones (where-model.ts); the header chip is the change's ONE key over every place it touches */
	const where = $derived(why ? whereOf(c, scenario) : null);
	const journey = $derived(why ? journeyOf(c, scenario) : null);
	/* ?opt=why: the banner says the chip's word (failedWord from the ONE recovered flag), the place and the failing prod place's own age: "Failing in prod · 17m" / "Failing in 3 apps · 8m" */
	const whyFailTitle = $derived(why && st.kind === 'failed' && lead ? `${failedWord(!!where?.failedRecovered)} in ${failApps > 1 ? `${failApps} apps` : whereWords(places.filter((p) => p.kind === 'failed').map((p) => ({ tier: p.tier, label: p.label })))}\u00a0·\u00a0${ago(lead.at ?? lead.row?.failure?.since ?? lead.row?.since)}` : null);
	/* banner v2 (?banner=v2): kind + facts of the three statements; the page lists several apps, so the App fact names them (one chip each) */
	const regionsOf = (ps: { tier: string; label: string }[]) => ps.map((p) => ({ tier: p.tier, regions: p.tier === 'prod' ? [p.label] : [] }));
	const appsOf = (ps: { app: string }[]) => (multiApp || ps.some((p) => p.app !== ps[0]?.app) ? [...new Set(ps.map((p) => p.app))] : []);
	const failAnatomy = $derived.by(() => {
		if (st.kind !== 'failed' || !lead) return undefined;
		const f = places.filter((p) => p.kind === 'failed');
		const w = whereOfRows(regionsOf(f));
		const a = bannerAnatomy({ kind: lead.row?.failure?.recovered || !(lead.row && failingNowAt(lead.row.href)) ? 'check-failed' : 'check-failing', app: appsOf(f)[0] ?? null, env: w.tiers[0] ?? null, place: w.place, check: check?.name ?? null, measured: lead.row?.failure?.recovered ? null : measuredOf(fb?.observations?.[0]), result: lead.row?.failure?.recovered ? null : (check?.message ?? null), version: lead.build, age: ago(lead.at ?? lead.row?.failure?.since ?? lead.row?.since) });
		return withApps(a, appsOf(f), w.tiers);
	});
	/* banner v2 (AD r3 B1): the most severe kind on the page leads. A place whose CURRENT deploy (a newer build) fails makes the header
	   chip read Failing, so the v2 banner states that failure, not the approval wait behind it; no action for another build's failure but Open rollout */
	const v2Page = $derived.by(() => { try { return page.url.searchParams.get('banner') === 'v2'; } catch { return false; } });
	/* the failing pill the header chip reads (where-model counts a newer build's failure on a place that carried the change) */
	const newerFail = $derived.by(() => {
		if (!v2Page || st.kind === 'failed' || where?.key !== 'failed') return null;
		for (const a of where.all) for (const p of a.pills) if (p.state === 'failed' && p.href) return { href: p.href, tier: p.tier as string, label: p.word ?? p.tier };
		return null;
	});
	const newerFailAnat = $derived.by(() => {
		if (!newerFail) return undefined;
		const fr0 = failureReason({ group: 'failed', href: newerFail.href });
		return bannerAnatomy({ kind: fr0?.recovered || !failingNowAt(newerFail.href) ? 'check-failed' : 'check-failing', env: newerFail.tier, check: fr0?.check ?? null, age: fr0?.since ? ago(fr0.since) : null });
	});
	const heldAnat = $derived.by(() => {
		if (st.kind !== 'waiting' && st.kind !== 'held') return undefined;
		const w = places.filter((p) => p.kind === 'waiting');
		const wh = whereOfRows(regionsOf(w));
		const hs = holds.map((h) => holdOfCause(h, (r) => ago(waitClock(r, scenario))));
		if (st.kind === 'waiting' || causes.some((h) => h.cause === 'Waiting for approval' && h.rows.some((r) => w.some((p) => p.href === r.href)))) hs.unshift({ kind: 'approval', tiers: wh.tiers, place: wh.place, age: lead?.row ? ago(waitClock(lead.row, scenario)) : null });
		return hs.length ? heldAnatomy(hs, { apps: appsOf(w) }) : undefined;
	});
	const rbAnatomy = $derived.by(() => {
		if (!rolledBackRows.length) return undefined;
		const rb = rollbackOf(rolledBackRows[0].href ?? '');
		const w = whereOfRows(regionsOf(rolledBackRows));
		return withApps(bannerAnatomy({ kind: 'rolled-back', app: appsOf(rolledBackRows)[0] ?? null, env: w.tiers[0] ?? null, place: w.place, from: rb.from, to: rb.to }), appsOf(rolledBackRows), w.tiers);
	});
	const failTitle = $derived(whyFailTitle ?? (st.kind === 'failed' && lead?.row ? `Deployment failed in ${failApps > 1 ? `${failApps} apps` : st.title.replace(/^Failing in /, '').replace(/-/g, '\u2011')}\u00a0·\u00a0${ago(lead.at ?? lead.row.failure?.since ?? lead.row.since)}` : st.title));
	const WHY_ROLE: Partial<Record<StateKey, 'failing' | 'held' | 'deploying' | 'checking'>> = { failed: 'failing', stuck: 'failing', approval: 'held', held: 'held', paused: 'held', rolledBack: 'held', deploying: 'deploying', checking: 'checking' };
	const whyChip = $derived.by(() => {
		const k = where?.key;
		if (!k) return null;
		if (k === 'rest') return { word: 'Deployed', role: 'ready' };
		const rec = k === 'failed' && where!.failedRecovered;
		return { word: k === 'failed' ? failedWord(rec) : STATE_WORD[k], role: WHY_ROLE[k] ?? 'held' };
	});
	/* a place the change failed on and the controller rolled back: the banner says so when nothing worse is the statement */
	const rolledBackRows = $derived(where ? where.rolledBack : []);
	/* ?opt=why: a banner that covers 2+ places has no "Open rollout" (each row and pill links to its own rollout); with one place it keeps it */
	const coverN = $derived(st.kind === 'failed' ? failed.length : st.kind === 'waiting' || st.kind === 'held' ? places.filter((p) => p.kind === 'waiting').length : rolledBackRows.length);
	const dropOpen = $derived(why && coverN > 1);
	/* ?opt=why: places named in the strip's order (staging before prod); a hold is ONE line: "Held by payments-svc in staging" for one rule, "Held by 2 rules: Business hours, Payout sign-off" for several (the cause words are heldCauses', the app page's) */
	const sortedPlaces = $derived([...places].sort((a, b) => tierRank(a.tier, 0) - tierRank(b.tier, 0)));
	const whyTitle = $derived(why ? statementOf(c, sortedPlaces, cl.all).title : st.title);
	const whyHeldTitle = $derived.by(() => {
		if (!why || st.kind !== 'held' || !holds.length) return whyTitle;
		const names = [...new Map(holds.flatMap((h) => h.cause.replace(/^(Held by|Waiting on) /, '').replace(/\s·.*$/, '').split(/,\s*/)).map((n) => n.replace(/\s+/g, ' ').trim()).filter(Boolean).map((n) => [n.toLowerCase(), n] as const)).values()];
		if (names.length > 1) return `Held by ${names.length} rules: ${names.join(', ')}`;
		return `${holds[0].cause.replace(/^Waiting on /, 'Held by ')} in ${whereWords(sortedPlaces.filter((p) => p.kind === 'waiting').map((p) => ({ tier: p.tier, label: p.label })))}`;
	});
	const mergeSha = $derived(why ? (changeCommits(c, scenario).commits[0]?.sha ?? null) : null);
	/* r4: the header carries ONE mono id (the build every app runs, else the merge commit's hash), so a hash is never printed twice; the Change card is not drawn on this page */
	const whyId = $derived(why ? (where?.sharedBuild ?? mergeSha) : null);
	/* r4: the age the banner above already prints (the failed headline's, or the rollback's); a Where row with the same age does not repeat it */
	/* r5: a hold's banner carries its age like the failed one ("Held by payments-svc in staging · 1h"): the held row's own clock (waitClock of THIS change's build), so the row prints neither word nor age */
	const heldAge = $derived(!why || !where || (st.kind !== 'waiting' && st.kind !== 'held') ? '' : (where.all.find((a) => a.state === 'held' || a.state === 'approval')?.age ?? ''));
	const bannerAge = $derived(!why ? '' : st.kind === 'failed' && lead ? ago(lead.at ?? lead.row?.failure?.since ?? lead.row?.since) : st.kind === 'waiting' || st.kind === 'held' ? heldAge : rolledBackRows.length ? rollbackOf(rolledBackRows[0].href ?? '').age : '');
	const heldBannerTitle = $derived(`${st.kind === 'held' ? whyHeldTitle : whyTitle}${heldAge ? `\u00a0·\u00a0${heldAge}` : ''}`);
	/* r5 (R4-W, binding): the headline of the banner the page draws; a Where row whose state word it already says drops the word */
	const whyBannerTitle = $derived(!why ? '' : st.kind === 'failed' && check ? (failTitle ?? '') : (st.kind === 'waiting' || st.kind === 'held') && lead ? heldBannerTitle : rolledBackRows.length ? (rollbackOf(rolledBackRows[0].href ?? '').auto ? 'Rolled back automatically' : 'Rolled back') : '');
	/* r5 (R4B-5, binding): the ages the page already prints (the banner's, the shown Where rows'): Journey does not repeat one on First deploy / Production */
	const shownAges = $derived(!why || !where ? [] : [bannerAge, ...where.apps.map((a) => (a.age !== bannerAge ? a.age : ''))].filter(Boolean));
	/* r5 (R4A-6, binding): the header's +/- is the PR's own diffstat (GitHub's pulls/{n}), else the lead deploy's range */
	/* r5 T1: ONE source each, never a value that flips after load: the +/- is the PR's own diffstat for a PR (absent until GitHub answers, never the deploy range's first) and the commit's range for a bare commit */
	const whyStat = $derived(!why ? null : c.prHref ? statOf(c, scenario) : head.stat?.add != null ? { add: head.stat.add, del: head.stat.del ?? 0, files: head.stat.files } : null);
	/* r5 T1 (truth): the header's person is the change's author as the PR / changes record names it (c.author: loaded with the page, the same name /changes
	   and GitHub print). The commit-range author arrives ~1s later from another source and differed (#103: paul-stevens, then sam-oliver), so it is not used here */
	const whyBy = $derived(why ? (mine ? null : (c.author ?? null)) : null);
	/* r5 (R4B-3, binding): the title never breaks inside a hyphenated name (platform-telemetry): a non-breaking hyphen, and text-wrap: pretty */
	const whyTitleText = $derived(why ? c.title.replace(/(\w)-(?=\w)/g, '$1\u2011') : c.title);
	const showHold = $derived(holds.some((h) => h.rows.length > 1 || h.rows[0]?.href !== lead?.href));
	/* the one order of a failed place's actions (view-models/failure-actions.ts): Retry leads for a recovered failure, so it is the phone row's one visible action, not an entry behind "⋯" */
	const failActs = $derived(failureActs<Act>(!!lead?.row?.failure?.recovered, {
		rollback: backHref ? (rollbackOwnedReason(backHref) ? { label: 'Roll back', icon: UndoOutline, key: 'rollback', disabled: true, title: rollbackOwnedReason(backHref)! } : { label: 'Roll back', href: backHref, icon: UndoOutline, key: 'rollback' }) : null,
		retry: lead ? { label: 'Retry', href: retryActionHref(lead.href), icon: RefreshOutline, key: 'retry' } : null,
		rest: lead ? [{ label: 'Open rollout', href: lead.href, quiet: true, key: 'open-rollout' }] : []
	}));
</script>

{#snippet failDetails()}{#if fb?.ev}<FailureDetails pool={fb.ev.pool} />{/if}{/snippet}
{#snippet links()}
	{#if ext}<a href={ext} target="_blank" rel="noopener noreferrer" class="btn btn-secondary" data-link="pr"><GithubSolid class="h-4 w-4" aria-hidden="true" />{c.prHref ? 'Open PR' : 'Open commit'}<span aria-hidden="true">↗</span></a>{/if}
	{#if checks?.href}<a href={checks.href} target="_blank" rel="noopener noreferrer" class="btn btn-secondary" data-link="checks">CI checks<span aria-hidden="true">↗</span></a>{/if}
{/snippet}

<div class="w-full px-4 py-6 sm:px-6" data-why-page={why ? '' : undefined} data-change-detail data-truth-kind="change-detail" data-truth-state={st.kind} data-truth-ref={c.refLabel} data-truth-author={c.author ?? ''} {...changeTruth(c, scenario)}>
	<PageHeader title={whyTitleText}>
		{#snippet titleAfter()}
			{#if why}{#if whyChip}<Chip role={whyChip.role as never} label={whyChip.word} class="shrink-0 self-center" />{/if}
			{:else}
			<!-- r4: the state beside the title, only when adverse (the strip and the banner say the rest); one coloured chip -->
			{#if st.kind === 'failed'}<Chip role="issue" label={failedWord(!!lead?.row?.failure?.recovered)} />{:else if st.kind === 'waiting' || st.kind === 'held'}<Chip role="held" label={st.kind === 'held' ? 'Held' : 'Waiting'} />{/if}
			{/if}
		{/snippet}
		{#snippet meta()}
			<!-- the lead row's facts (CF8): merged ago · people with roles · the 20 mono build the change is in · diffstat · commits; below 640 the people are the author only and the header-row links follow -->
			<!-- changedetail-8 CD8: a two-slot row: "Merged 5h ago" left, the author's face and login right; "merged by X" (only when the merger is not the author) and the links on the second line below lg -->
			<!-- r34 r2: at most THREE facts, one .dot-list (never typed "·"): merged ago | people | the build; the diffstat and the files live in the Commits card, the links drop under the meta below lg -->
			<div class="flex min-w-0 flex-col gap-1" data-meta-block>
				{#if !why}
				<!-- identity (exp/identity): the change page spells the change like every list does: app (with its repo, here only) · #PR
				     (links to GitHub) · author, then the people roles and when. No build beside the title: it lives on the rollout and app pages. -->
				<ChangeIdentity layout="meta" ref={headRef} author={mine ? null : byWho} class="cd-id">
					{#snippet lead()}<span data-meta-app><AppIdentity name={idApp} repo={idRepo} showRepo="always" tone="muted" /></span>{/snippet}
					{#snippet tail()}{#if mine}<span data-people>yours</span>{/if}<span data-meta>{c.prNumber != null ? 'Merged' : 'Committed'} {ago(c.mergedAt)} ago</span>{/snippet}
				</ChangeIdentity>
				{:else}
				<div class="dot-list min-w-0"><div class="dot-list-row flex items-center gap-y-1 max-sm:flex-nowrap sm:flex-wrap">
					{#if !why}<span class="whitespace-nowrap" data-meta>{c.prNumber != null ? 'Merged' : 'Committed'} {ago(c.mergedAt)} ago</span>{/if}
					{#if mine}<span class={why ? 'text-fg-muted' : ''} data-people>yours</span>{:else if (why ? whyBy : byWho)}{@const who = (why ? whyBy : byWho)!}<span class="inline-flex min-w-0 items-center gap-2 {why ? 'text-fg-muted' : ''}" data-people data-people-name={who}><Avatar name={who} src={avatarSrc(who)} size={24} /><span class="min-w-0 truncate">{who}{#if mergedBy && !why}<span class="text-fg-subtle max-sm:hidden" data-merged-by>{' '}(merged by {c.author})</span>{/if}</span></span>{/if}
					{#if !why && head.build && head.build !== ref}<span class="t-code whitespace-nowrap text-fg" data-head-build>{head.build}</span>{:else if why && whyId}<span class="t-code-sm whitespace-nowrap text-fg-muted" data-head-build>{whyId}</span>{/if}
						{#if why && whyStat}<span class="t-code-sm whitespace-nowrap text-fg-subtle" data-diff-stat>+{whyStat.add} −{whyStat.del}</span>{/if}<!-- changes-r6: the diffstat is the Change card's again (one fact, once) -->
				</div></div>
				{/if}
				<span class="flex flex-wrap items-center gap-x-4 lg:hidden" data-header-links>
					{#if ext}<a href={ext} target="_blank" rel="noopener noreferrer" class="nav-link inline-flex min-h-11 items-center max-sm:-my-1" data-link="pr-phone"><GithubSolid class="mr-1.5 h-4 w-4" aria-hidden="true" />{c.prHref ? 'Open PR' : 'Open commit'}<span aria-hidden="true" class="ml-1">↗</span></a>{/if}
					{#if checks?.href}<a href={checks.href} target="_blank" rel="noopener noreferrer" class="nav-link inline-flex min-h-11 items-center whitespace-nowrap max-sm:-my-1" data-link="checks-phone">CI checks<span aria-hidden="true" class="ml-1">↗</span></a>{/if}
				</span>
			</div>
		{/snippet}
		{#snippet actions()}
			<span data-desktop-only class="contents">{@render links()}</span>
		{/snippet}
		{#snippet below()}
			{#if !why}<ChangeStrip change={c} {scenario} class="mt-4" />{/if}
		{/snippet}
	</PageHeader>

	<div class="mt-6 max-sm:mt-4 empty:hidden" data-statement>
		{#if newerFail && newerFailAnat}
			<StatementBanner anatomy={newerFailAnat} severity="failed" title={newerFail.label} secondary={[{ label: 'Open rollout', href: newerFail.href, key: 'open-rollout' }]} />
		{:else if st.kind === 'failed' && check}
			<!-- changedetail-9 CE8: the tab's set and order for a failed deploy: [Retry] [Roll back] + the quiet "Open rollout ›"; r34 S1a: the shared StatementBanner owns the shell and the phone action row -->
			<StatementBanner anatomy={failAnatomy} severity="failed" title={failTitle} {check} observations={fb?.observations} message={fb?.message} footnoteLabel={fb?.ev ? 'Details' : undefined} footnoteBody={fb?.ev ? failDetails : undefined} recovered={!!lead?.row?.failure?.recovered}
				primary={failApps > 1 ? undefined : failActs.primary?.key === 'rollback' && back ? (failActs.primary.disabled ? failActs.primary : { ...failActs.primary, title: `Roll back to ${back}` }) : failActs.primary}
				secondary={failApps > 1 ? [] : failActs.secondary.filter((a) => !(dropOpen && a.key === 'open-rollout')).map((a) => (a.key === 'rollback' && back && !a.disabled ? { ...a, title: `Roll back to ${back}` } : a))} />
		{:else if (st.kind === 'waiting' || st.kind === 'held') && lead}
			<!-- the tab's held banner: the held hue with the pause disc; ONE button, and it says what it does: it navigates (CF1) -->
			<StatementBanner anatomy={heldAnat} severity="held" title={why ? heldBannerTitle : st.title} message={why ? undefined : st.line ?? (st.kind === 'held' && lead.row ? (holdWord(lead.row, scenario) ?? undefined) : undefined)} messageDesktopOnly={st.kind !== 'held'}
				primary={approve ? (approveAct(lead.row ? approvalTarget(lead.row, scenario) : null, { icon: CheckOutline }) ?? { label: 'Approve', href: actionHref(approve), icon: CheckOutline, key: 'approve' }) : undefined}
				secondary={dropOpen ? [] : [{ label: 'Open rollout', href: lead.href, ...(approve ? { quiet: true } : {}), key: 'open-rollout' }]} />
		{:else if why && rolledBackRows.length}
			<!-- change-page-why: the change failed and the controller rolled it back: the rollback banner's headline, the place in whereWords, one way to the rollout -->
			{@const rb = rollbackOf(rolledBackRows[0].href ?? '')}
			{#snippet rbAge()}{#if rb.age}<span class="t-meta tabular-nums" data-rollback-age>{rb.age}</span>{/if}{/snippet}
			<Banner anatomy={rbAnatomy} severity="warning" icon={UndoOutline} title={rb.auto ? 'Rolled back automatically' : `Rolled back in ${whereWords(rolledBackRows.map((r) => ({ tier: r.tier, label: r.label })))}`} extra={rbAge}
				move={rb.from && rb.to ? { from: rb.from, to: rb.to } : undefined} line={rb.line ?? undefined}
				secondary={dropOpen ? undefined : { label: 'Open rollout', href: rolledBackRows[0].href ?? undefined, key: 'open-rollout' }} />
		{:else if st.kind === 'landed' || st.kind === 'healthy'}
			<!-- CG10: no "Live in 3 prod regions" band: the strip's marks and the Places' rollup say it; a band that restates them costs a card -->
		{:else}
			<div class="flex items-start gap-3 rounded-md border border-line bg-surface px-4 py-3">
				<span class="flex h-6 items-center"><StatusMark state="newest" /></span>
				<div class="min-w-0"><p class="t-heading text-fg" data-statement-title>{st.title}</p></div>
			</div>
		{/if}
	</div>

	<!-- r5 sidebars (Luka 2026-11-30): History is the page's object; beside it a FLUID side column (3fr / 2fr, grows with the screen) holds what
	     is different: the change's commits (only when more than one), what holds it (only when not the banner's own subject) and the Summary timings. Below a
	     ~1080px body the side cards follow History. -->
	{#if why && where && journey}
	<!-- change-page-why r4: Where it runs (the focal card), then Journey: stacked below a 1080px body, side by side 3fr | 2fr from it (the change's commits are the header's id + diffstat; the Holding card is not drawn: the banner names the hold once) -->
	<div class="cd-body mt-4" data-why>
		<div class="cd-sections" data-layout="sections">
			<ChangeWhere {where} {bannerAge} bannerTitle={whyBannerTitle} class="cd-where" />
			<ChangeJourney steps={journey} hide={shownAges} class="cd-journey" />
		</div>
	</div>
	{:else}
	<div class="cd-body mt-4"><div class="cd-split" data-layout="aside-fluid" data-layout-reason="the change, its holds and its timings beside its History">
		<ChangeHistory {events} {multiApp} headBuild={head.build} ciHref={checks?.href ?? null} class="cd-history min-w-0" />
		<aside class="cd-rail flex min-w-0 flex-col gap-4" aria-label="What holds this change and what happened to it">
			<!-- changes-r6 (Luka 2026-12-03 "missing stuff"): the Change card is back for a one-commit change too: it is the only place the commit's sha,
			     its file count and the checks line live (da72c4d5b dropped them with the card) -->
			{#if cm.commits.length > 0}<ChangeCard commits={cm.commits} stat={head.stat} checkText={checkText} class="cd-change" />{/if}
			{#if showHold}<HoldingCard {holds} class="cd-hold" />{/if}
			<Card icon={ChartLineUpOutline} title="Summary" verdict={`${ago(c.mergedAt)} since ${c.prNumber != null ? 'merge' : 'commit'}`} padded={false} class="cd-summary">
				<dl class="divide-y divide-line-subtle">
					<!-- AD r5 (4), only with ?opt=lean until Luka OKs it: places running it / production deployed are the strip's own counts -->
					{#if !lean}
					<div class="flex items-baseline justify-between gap-3 px-4 py-3" data-summary-places><dt class="t-meta text-fg-subtle">Places running it</dt><dd class="t-ui tabular-nums">{#each reach.parts as part, i (part.text)}{#if i > 0}<span class="text-fg-subtle">{" · "}</span>{/if}<span class={hueInk(summaryInk(part.ink))}>{i === 0 ? (part.short ?? part.text) : part.text}</span>{/each}</dd></div>
					{#if prodPl.length > 1}<div class="flex items-baseline justify-between gap-3 px-4 py-3" data-summary-prod><dt class="t-meta text-fg-subtle">{multiApp ? 'Production places deployed' : 'Production regions deployed'}</dt><dd class="t-ui tabular-nums text-fg">{prodDone} of {prodPl.length}</dd></div>{/if}
					{/if}
					{#if carrying}<div class="flex items-baseline justify-between gap-3 px-4 py-3" data-summary-builds><dt class="t-meta text-fg-subtle">Builds carrying it</dt><dd class="t-ui tabular-nums text-fg">{carrying}</dd></div>{/if}
					{#each [{ k: `${c.prNumber != null ? 'Merge' : 'Commit'} to first deploy`, v: how.toFirst ?? 'not deployed yet', parts: null }, { k: `${c.prNumber != null ? 'Merge' : 'Commit'} to production`, v: noReleases && !how.toProd ? `won't reach production: ${noReleases.label.toLowerCase()}` : 'not in production yet', parts: how.toProd }, ...(how.failed ? [{ k: 'Failed deploys', v: String(how.failed), parts: null }] : [])] as row (row.k)}
						<div class="flex items-baseline justify-between gap-3 px-4 py-3"><dt class="t-meta text-fg-subtle">{row.k}</dt><dd class="t-ui tabular-nums text-right {row.k === 'Failed deploys' && how.failedNow ? 'text-fg' : 'text-fg'}">{#if row.parts}{#each row.parts as part, i (part.text)}{#if i > 0}<span class="text-fg-subtle">{" · "}</span>{/if}<span class={hueInk(summaryInk(part.ink))} data-failing={part.ink === 'danger' ? '' : undefined}>{part.text}</span>{/each}{:else if /^(not |won't )/.test(row.v)}<span class="t-meta text-fg-subtle" data-pending>{row.v}</span>{:else}{row.v}{/if}</dd></div>
					{/each}
				</dl>
			</Card>
		</aside>
	</div></div>
	{/if}
</div>

<style>
	/* r5 sidebars: History + a fluid side column from a ~1080px body (the 1440 viewport); the side is 2fr of 5 (the rollout tab's split), so it grows with the screen */
	.cd-body { container: cdbody / inline-size; min-width: 0; }
	.cd-split { display: flex; flex-direction: column; gap: 16px; }
	.cd-sections { display: flex; flex-direction: column; gap: 16px; }
	/* change-page-why r4: Where | Journey are side by side from a 1080px body (the 1440 viewport; the strip is compact, so a full-width row was mostly gap), 3fr | 2fr, fluid */
	/* r5 (R4A-2, binding): Where first and full width below a 1600px body; side by side 3fr | 2fr only from 1600 */
	@container cdbody (min-width: 1600px) { .cd-sections { display: grid; grid-template-columns: minmax(0, 3fr) minmax(0, 2fr); align-items: start; } }
	/* r4: a title fills its line before it wraps (the shared .t-title balances, which leaves space on every line of a phone's two-line title) */
	:global([data-why-page] h1) { text-wrap: pretty; }
	@container cdbody (min-width: 1080px) { .cd-split { display: grid; grid-template-columns: minmax(0, 3fr) minmax(0, 2fr); align-items: start; } }
</style>
