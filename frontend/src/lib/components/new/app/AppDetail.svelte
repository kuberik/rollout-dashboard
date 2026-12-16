<script lang="ts">
	import { findRolloutByPath, rolloutsAtPaths } from '$lib/rollout-identity';
	import { tick, untrack } from 'svelte';
	import { reportFailure } from '$lib/stores/failure-toasts.svelte';
	import { rolloutFailureTarget } from '$lib/view-models/failure-target';
	import { siteOf } from '$lib/view-models/sites-waves';
	import Toast from '$lib/components/Toast.svelte';
	import { failureText, retryFailureText, RETRY_FAILED } from '$lib/view-models/failure-text';
	import { toastHideTimer } from '$lib/view-models/toast-timer';
	import RolloutHeaderFlows from '$lib/components/RolloutHeaderFlows.svelte';
	import { rolloutMatchesEnvironment } from '$lib/source-dashboard';
	import { newestFirst } from '$lib/instant';
	import ReleaseSourceNotice from '$lib/components/ReleaseSourceNotice.svelte';
		import { releaseCandidates } from '$lib/releases/registry.svelte';
	/**
	 * r34 v2 AD — APP DETAIL (/apps/<name>): "Where does this app run, which build is where, what is failing or waiting, and
	 * what is the next build to arrive?" The list's object (the Apps lead Facia) reappears at page scale; the tabs' grammar
	 * carries it: header (24 name · 20 mono build · the tab's pill · star · meta with Avatar + commit title) → the tab's env
	 * strip at full width → the statement (AlertPanel) when a place fails → main + rail.
	 *
	 * REFERENCE REGIONS (named, then reused): the rollout Overview header (name / build + pill, meta line, PromotionLane strip),
	 * its banner (AlertPanel unwrapped), Rollouts' card of RolloutRow rows with the lead opened as the Slipway, the Overview's
	 * Newer-builds rows (AppBuilds), Rollouts' rail (HoldingCard) and the product's How it's going / Recent activity cards.
	 * NEW BY DESIGN: only the composition — the header is the Facia's lead head at page scale. The Facia itself is a list tile
	 * (an <li> with its own frame and state panel), so the header is built from the SAME parts (laneOf + PromotionLane, the
	 * data.ts deployedBuild / newestBuild / stateWord, the Facia's one-place-in-focus rule), not by importing the tile.
	 * Lineage: the Apps lead tile (r34 v2). Proportions: the Overview header at y121–243.
	 *
	 * RETIRED ON THIS BRANCH: the old live-query page body (a 4,000-line Direction-B page: Needs-you task blocks, Promotion
	 * pipeline, exposure bar). Facts come from new/data.ts keyed by the route param, so the page agrees with the Apps tile and the
	 * tabs. The live /api/rollouts query survives ONLY to hand ChangeVersionModal a real Rollout and to feed the rail's
	 * How it's going / Recent activity cards, which read rollout histories.
	 * v2 r2 (AD): the statement is the Apps tile's own (AlertPanel + FailedCheckLine + Retry · Roll back · Open rollout), the strip is the
	 * tab's at 156px tiles with "All environments ›", Places = ONE row per place (RolloutRow subject="app", healthy ones closed) under a
	 * band of production region cells (RegionBand), Builds says where a build runs and offers ONE Deploy per place, the rail's Holding lists
	 * this app's own gates incl. approvals (AppGates; rail retired 2026-11-30, the banner states a real hold). Every hold sentence comes from app-model.ts over data.ts placeHolds/gatesOf.
	 * r34 builds-lag (B): Places + Builds are ONE card, the Sounding ledger (AppBuilds): the app's build sequence with every place standing once on the build it runs; the lag is the place's position in it. Approve is the statement's on the phone and a btn-xs on the place row from sm up.
	 * ONE PRIMARY: Roll back, in the statement; the opened row keeps Open rollout only.
	 */
	import { siteCount, regionsPhrase } from '$lib/view-models/regions';
	import { approveAct } from '../approvals.svelte';
	import { page } from '$app/state';
	import { createQuery, createQueries } from '@tanstack/svelte-query';
	import { publishHeldHere, heldKeyOfHref } from '$lib/view-models/held-here.svelte';
	import { heldHereOfDetail } from '$lib/view-models/held-here';
	import { publishGatePretty } from '$lib/view-models/gate-pretty.svelte';
	import { prettyMapOf } from '$lib/view-models/gate-pretty';
	import AppIdentity from '$lib/components/new/identity/AppIdentity.svelte';
	import Avatar from '$lib/components/Avatar.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import Card from '$lib/components/Card.svelte';
	import { causeText, splitCause, type Cause } from '$lib/view-models/gate-label';
	import { appKeyOf, bannerSeverityOf } from '$lib/view-models/app-state-word';
	import StatementBanner from '$lib/components/StatementBanner.svelte';
	import type { Act } from '$lib/components/ActRow.svelte';
	import { failureActs } from '$lib/view-models/failure-actions';
	import StarToggle from '$lib/components/StarToggle.svelte';
	import PromotionLane from '$lib/components/PromotionLane.svelte';
	import ChangeVersionFlow from '$lib/components/ChangeVersionFlow.svelte';
	import NotFound from '$lib/components/NotFound.svelte';
	import { CodeBranchOutline, ClockOutline, ChevronRightOutline, UndoOutline, CheckOutline, RefreshOutline } from 'flowbite-svelte-icons';
	import { rolloutsListQueryOptions, clusterInfoQueryOptions, rolloutQueryOptions } from '$lib/api/rollouts';
	import { apiPath } from '$lib/api/urls';
	import { now } from '$lib/stores/time';
	import { href } from '$lib/paths';
	import type { Rollout } from '../../../../types';
	import { lagFit } from './lag-fit';
	import AppBuilds, { type PlaceView } from './AppBuilds.svelte';
	import { ledgerPlace } from './ledger-word';
	import AppGates from './AppGates.svelte';
	import AppPulse from './AppPulse.svelte';
	import TimeToProd from '../TimeToProd.svelte';
	import { changes as allChangesOf, NOW as clockNow } from '../data';
	import { classified as classifiedChange, spineOf as spineOfChange, howFacts as howFactsOf } from '../change/detail-model';
	import { ttpInputOf } from '../change/ttp-input';
	import { buildTtp, appTtp, fmtSpan, TTP_PHRASE } from '$lib/view-models/time-to-prod';
	import Shipped from '../Shipped.svelte';
	import AppActivity from './AppActivity.svelte';
	import Stages from '../stages/Stages.svelte';
	import { stagesOf, releaseLine, releasesInFlight } from '../stages/stages-model';
	import { laneOf, approvalOf } from '../Footprint.svelte';
	import { rollbackOwnedReason, failureRecovered, failureSinceAt, apps, heldHere, ago, approvalTarget, appHolds, heldBanner, avatarSrc, deployedBuild, tabPill, heldCauses, waitClock, shortBuild, urgencyClass, checkClock, placeHolds, pinSinceOfHref, legacyPolicyAt, gatesOf, rowsOf, stepsOf, type HomeState, type TRow, type PlaceHold } from '../data';
	import { rowAction, plural, actionHref, VIEWER, tabEnv, envTheme, byFailRank } from '../rollout-view';
	import FailureDetails from '$lib/components/FailureDetails.svelte';
	import { bannerEvidence, measuredOf } from '$lib/view-models/health-failures';
	import { failingNowAt } from '$lib/components/new/data';
	import { formatTimeAgoCompact, getDisplayVersion } from '$lib/utils';
	import { approvalIn, failedWord, rowPlaceName } from '../state-words';
	import { bannerAnatomy } from '$lib/view-models/banner-anatomy';
	import { heldAnatomy, holdOfCause, holdOfPin, openGatesAct, whereOfRows } from './banner-kind';
	import { splitEnvName } from '$lib/env-badge';
	/** ?opt=film AD r4: the failure banner names the place the way its ledger chip does: a region by its own name ("eu-west-2", the chip's
	 *  right half, never "prod-eu-west-2", which clipped at 390), a bare tier by the tier ("staging") */
	const filmPlaceName = (r: Parameters<typeof rowPlaceName>[0]): string => { const n = rowPlaceName(r); return splitEnvName(n).place ?? n; };
	import { rolloutStateChip } from '$lib/view-models/rollout-state-chip';
	import { approvalMessage, behindOfPlace, pillOf, buildsOf, holdRows, ledgerOf, pinnedPlaces, pinnedVersion, causeLineOf, newerThan, heldAnywhere, ledgerWait, placesInPillState, placesPhrase, tierRank, type HoldRow } from './app-model';

	let { state: scenario, name, tab = 'overview', release: wanted = null, lean = false, film = false }: { state: HomeState; name: string; /** `?opt=film` (app-page-film, needs Luka's OK): the film-grade refinements (one-line rows, neutral words, bounded side column) */ film?: boolean; /** r5 `?opt=lean` (AD r5 trim, needs Luka's OK): no Holding card for the one hold the banner already names */ lean?: boolean; /** Progress tab: the release the page draws (the `?release=` param); unknown or none = the default */ release?: string | null; /** 'overview' (default, the page as ever) or 'pipeline' (app-pipeline r0: the same header and statements, then the Pipeline card at full width, no strip row, no rail) */ tab?: 'overview' | 'progress' | 'history' } = $props();
	const pipeline = $derived(tab === 'progress');
	const history = $derived(tab === 'history');
	const pipe = $derived(pipeline ? stagesOf({ kind: 'app', app: name, release: wanted }, scenario) : null);
	const release = $derived(pipe?.release ? releaseLine(name, scenario, pipe.release) : null);
	const rail = $derived(pipeline ? releasesInFlight(name, scenario).items : null);

	const A = $derived(apps(scenario));
	const item = $derived(A.items.find((a) => a.app === name) ?? null);
	/** an app whose places have no releases (no source, or an empty catalogue) has no builds to count: one state, everywhere */
	const noReleases = $derived(item?.noReleases ?? null);
	const built = $derived(item ? laneOf(item, A.R.c.m as never, A.R.c.events as never) : null);
	const approvals = $derived((A.R.groups.find((g) => g.key === 'approval')?.rows ?? []) as TRow[]);

	/* ── one row per PLACE: the model's row where the place has one (unfolded per region), else a closed healthy place ── */
	const places = $derived(placeHolds(name, scenario));
	/* TIME TO PROD (rail card after the holds): this app's last 7 merged changes, each read exactly as its change page reads it; from three that reached
	   prod the per-stage MEDIAN, below three the last one ("last change", never a median of one, R1-DES-9). Constant size: at most 7 changes
	   however many deploys a day. The app page holds no PR record, so Review is not part of this card. */
	const ttpMedian = $derived.by(() => {
		if (pipeline) return null;
		const mine = allChangesOf(scenario).items.filter((c) => c.apps.includes(name) && c.mergedAt).sort((a, b) => Date.parse(a.mergedAt) - Date.parse(b.mergedAt)).slice(-7);
		const vms = mine.flatMap((c) => {
			const cl = classifiedChange(c, scenario);
			const ev = spineOfChange(c, scenario, cl.places);
			const how = howFactsOf(c, cl.places, cl.all, ev);
			const vm = buildTtp(ttpInputOf({ mergedAt: c.mergedAt, places: cl.places, all: cl.all, events: ev, prodAt: how.prodAt, now: clockNow.getTime() }));
			return vm ? [vm] : [];
		});
		return appTtp(vms);
	});
	/* round 2 B4: the held places' gate objects (the Gates tab's own source, same query key) give the pretty names the fleet list lacks */
	const heldPlaces = $derived(places.filter((p) => p.holdReason === 'approval' || p.holdReason === 'rule'));
	const gateQueries = createQueries(() => ({
		queries: heldPlaces.map((p) => { const [, , cluster, ns, nm] = p.href.split('/'); return rolloutQueryOptions({ namespace: ns, name: nm, cluster, options: { staleTime: 15000, retry: false } }); }),
		// See ChangeVersionModal `pickerTitleQueries`: svelte-query 6.0.12 throws when a top-level result array shrinks by 2+.
		combine: (results) => ({ items: results.map((r) => ({ data: r.data })) })
	}));
	$effect(() => { gateQueries.items.forEach((q, i) => { const h = heldPlaces[i]?.href; const key = h ? heldKeyOfHref(h) : null; if (!q.data || !key) return; const [, , cluster, ns] = (h as string).split('/'); publishGatePretty(cluster, ns, prettyMapOf(q.data.rolloutGates)); publishHeldHere(key, heldHereOfDetail(q.data as never)); }); });
	const gates = $derived(gatesOf(name, scenario));
	const rowFor = (p: PlaceHold): TRow => {
		const un = rowsOf(scenario, p.tier, p.label).find((r) => r.app === name);
		if (un) {
			/* an unfolded region only carries the action that targets ITS rollout (Approve acts on the first of a folded row's regions) */
			const own = un.action && un.action.href === p.href ? un.action : null;
			return own === un.action ? un : { ...un, action: own, needsYou: un.needsYou && !!own };
		}
		const dep = deployedBuild({ app: name, href: p.href, version: p.runs });
		return {
			key: `${name}@${p.env}`, app: name, tier: p.tier, where: p.place, regions: p.tier === 'prod' ? [p.label] : [], state: p.state, group: 'rest', glyph: 'rest', word: '', change: null,
			version: p.runs, since: pins.has(p.place) ? pinSinceOfHref(p.href) : dep.at, href: p.href, needsYou: false, lead: false, action: null, cause: null, pipeline: null,
			steps: stepsOf({ state: 'healthy', pipeline: null }).map((s) => ({ ...s, state: 'done' as const })), failure: null, place: p.place, deployedAt: dep.at, regionsOf: null, stillChecking: false
		} as unknown as TRow;
	};
	/* apps-12 AT6: nothing adverse (every place at rest) = the PIPELINE's order (dev → test → staging → prod); otherwise production first, then the most urgent */
	const placeRows = $derived.by(() => {
		const all = places.map((p) => ({ p, r: rowFor(p) }));
		const quiet = all.every((x) => urgencyClass(x.r) >= 4);
		return all
			.sort((a, b) => quiet
				? tierRank(a.p.tier) - tierRank(b.p.tier) || a.p.label.localeCompare(b.p.label)
				: Number(b.p.tier === 'prod') - Number(a.p.tier === 'prod') || urgencyClass(a.r) - urgencyClass(b.r) || (urgencyClass(a.r) < 5 ? newestFirst(a.r.since, b.r.since) : 0) || tierRank(a.p.tier) - tierRank(b.p.tier) || a.p.label.localeCompare(b.p.label))
			.map((x) => x.r);
	});
	/* AA4 + builds-lag: the statement owns Roll back (a failing app) once; Approve is the statement's at every width (owner 2026-11-08: one Approve, like the change page); a place row carries none unless a failure owns the banner */
	const ownedByStatement = (r: TRow): TRow => ((r.group === 'approval' && !failRow) || (failRow && r.key === failRow.key) ? { ...r, action: null } : r);
	const rows = $derived(placeRows.filter((r) => r.group !== 'rest'));
	const failing = $derived(placeRows.filter((r) => r.group === 'failed'));
	/* AA4: the statement (a waiting app) owns Approve, once; a row of an approval place carries no second one */
	const calm = $derived(scenario !== 'incident' && !failing.length);
	/* owner 2026-11-12 (waves, "environments jumping"): no step pane opens or closes by itself as state changes, in a wave or for a single place; a pane opens only on the reader's click (a place's chevron). */
	const leadKey: string | null = null;
	/* owner §5: on the phone the lead place shows its short version (state line + next build) and the step pane waits behind its chevron; from sm up the lead's pane is open. One open at a time. */
	let phone = $state(typeof matchMedia !== 'undefined' && matchMedia('(max-width: 639px)').matches);
	$effect(() => { const mq = matchMedia('(max-width: 639px)'); phone = mq.matches; const f = () => (phone = mq.matches); mq.addEventListener('change', f); return () => mq.removeEventListener('change', f); });
	let picked = $state<string | null | undefined>(undefined);
	const openKey = $derived(picked !== undefined ? picked : phone ? null : leadKey);
	const flip = (k: string) => (picked = openKey === k ? null : k);
	/* AP1 (2026-11-13): each node's lag is the catalogue distance of THAT place, the same number the ledger below prints */
	const lane = $derived.by(() => {
		if (!built) return null;
		const L = built.lane;
		const swap = new Map<unknown, typeof L.stages[number]>();
		const fix = (n: typeof L.stages[number]) => {
			/* no releases: no lag and no "newest" (a neutral ring), whatever the history says. Otherwise the ONE behind: the catalogue distance (app-model behindOfPlace), the number the ledger prints. */
			const m = noReleases ? { ...n, behind: 0, state: n.state === 'newest' ? ('behind' as const) : n.state } : { ...n, behind: behindOfPlace(hrefFor(n), name) };
			swap.set(n, m);
			return m;
		};
		const byTier = Object.fromEntries(Object.entries(L.byTier).map(([t, ns]) => [t, (ns ?? []).map(fix)])) as typeof L.byTier;
		return { ...L, byTier, stages: L.stages.map((n) => swap.get(n) ?? n), prod: L.prod.map((n) => swap.get(n) ?? n), lead: L.lead ? swap.get(L.lead) ?? L.lead : null };
	});

	/* the Facia's one-place-in-focus rule: an approval row for an app outside the needs band, else the app's worst row, else its first production place */
	const attention = $derived(!!item && (item.group === 'needs' || !!approvalOf(item, approvals)));
	const appr = $derived(item && attention && item.group !== 'needs' ? approvalOf(item, approvals) : null);
	const stateRow = $derived(appr?.row ?? item?.row ?? null);
	/* AP5: ONE header subject in every scenario: what PRODUCTION runs (the most urgent prod place), never the dev/test place a routine deploy is moving through; an app with no prod place falls back to the Facia's focus */
	/* apps-12 AT1: the headline place is app-model's pillOf (the Facia reads the same function) */
	const headPill = $derived(pillOf(places, scenario));
	const prodFocus = $derived(headPill ? placeRows.find((r) => r.href === headPill.place.href) ?? null : null);
	const focus = $derived.by(() => {
		if (!item) return null;
		if (prodFocus) return { app: item.app, href: prodFocus.href, version: prodFocus.version, state: prodFocus.state, word: prodFocus.word };
		if (stateRow) return { app: item.app, href: stateRow.href, version: stateRow.version, state: stateRow.state, word: stateRow.word };
		const p = item.placeList.find((x) => x.tier === 'prod') ?? item.placeList[0];
		return p ? { app: item.app, href: p.href, version: p.version, state: p.state, word: '' } : null;
	});
	const dep = $derived(focus ? deployedBuild(focus as never) : null);
	const build = $derived(dep?.build || focus?.version || '');
	const commit = $derived(dep?.title ? { title: dep.title, who: dep.author } : null);
	/* AA2: the header describes the PRINTED build, as the tab does: the tab's pill (the deployed entry's own bake word, so a build held in prod still reads DEPLOYED), the tab's age (when it deployed),
	   and the builds newer than IT at the focus place — a newest build says no "N newer builds" */
	const pill = $derived(headPill ? { word: headPill.word, role: headPill.role } : null);
	/* the app's ONE state (view-models/app-state-word.ts): the pill, the card and the banner's tone all read it */
	const appKey = $derived(appKeyOf(places));
	/* ?opt=pill: the app's state pill beside the app name, not beside the build */
	const pillByName = $derived(page.url.searchParams.get('opt') === 'pill');
	/* ?opt=film&build=a|b (Luka 2026-12-04: no in-card accordion): how a build row opens; a = the floating BuildPopover (default), b = the row links to its change page */
	const filmBuildOpen = $derived(page.url.searchParams.get('build') === 'b' ? 'b' : 'a');
	const age = $derived(ago(dep?.at));
	const focusPlace = $derived(places.find((p) => p.href === focus?.href) ?? null);
	const newer = $derived(focusPlace?.heldBuilds.length ?? 0);
	/* AP2: "in <places>" lists only the places that run this build IN THE PILL'S STATE (FAILED in production, not in every place the build also runs healthy) */
	const runsAt = $derived(build ? placesInPillState(places, build, pill?.word ?? '') : []);
	/** r2 apps fix 8: where the pill's build runs, as JOINED env badges ([PROD | eu-west]; several prod regions fold to [PROD | 3 regions]) */
	const runsBadges = $derived.by(() => {
		/* `short`: a compact form of the chip for a phone, "PROD ·3" for "[PROD | 3 prod regions]"; shown in place of the whole chip when the whole chip does not fit the row, before "+N" */
		const out: { label: string; theme: ReturnType<typeof envTheme>; short?: { label: string; count: number } }[] = [];
		const prod = runsAt.filter((x) => x.tier === 'prod');
		const prodSites = siteCount(prod.map((x) => x.label));
		const prodRegions = regionsPhrase(prodSites, 'prod');
		if (prodRegions) out.push({ label: prodRegions, theme: envTheme('prod'), short: { label: 'prod', count: prodSites } });
		const seen = new Set<string>();
		for (const x of runsAt) {
			if (x.tier === 'prod' && prodRegions) continue;
			const lab = tabEnv({ tier: x.tier, label: x.label }).replace(/^production$/, 'prod');
			if (seen.has(lab)) continue;
			seen.add(lab);
			out.push({ label: tabEnv({ tier: x.tier, label: x.label }).replace(/^production$/, 'prod'), theme: envTheme(x.tier) });
		}
		return out;
	});
	/* the "in" chips that did not fit the build row's one line (wrapped under the clipped first line, or cut by its right edge; hidden whole, never half-drawn) */
	let runsEl = $state<HTMLElement | undefined>();
	let hiddenRuns = $state(0);
	$effect(() => {
		const el = runsEl;
		void runsBadges.length;
		if (!el) {
			hiddenRuns = 0;
			return;
		}
		const measure = () => {
			/* a chip caps itself at its container (max-width 100%), so a chip that does not fit shows as content wider than its own box */
			const outside = (c: HTMLElement) => c.offsetTop > 2 || c.offsetLeft + c.offsetWidth > el.clientWidth + 1 || c.scrollWidth > c.clientWidth + 1;
			const short = el.querySelector<HTMLElement>('[data-run-short]');
			const chips = [...el.children].filter((c) => !c.hasAttribute('data-run-short')) as HTMLElement[];
			el.style.width = '';
			for (const c of chips) { c.style.display = ''; c.style.visibility = ''; }
			if (short) short.style.display = 'none';
			/* the first chip does not fit whole: try its compact form in its place; only when even that does not fit does it join the "+N" */
			let compact = false;
			if (short && chips[0] && outside(chips[0])) {
				chips[0].style.display = 'none';
				short.style.display = 'inline-flex';
				if (outside(short)) { short.style.display = 'none'; chips[0].style.display = ''; } else compact = true;
			}
			let n = 0;
			for (const c of compact ? chips.slice(1) : chips) {
				const out = outside(c);
				c.style.visibility = out ? 'hidden' : '';
				if (out) n++;
			}
			hiddenRuns = n;
			/* hidden chips keep their box, so the box would still reach the row's right edge and "+N" would sit a gap away from the last chip drawn: shrink the box to the chips that show (the row, not this box, is what the observer watches, so this cannot loop) */
			if (n > 0) {
				const shown = [...(compact ? [short] : []), ...chips].filter((c): c is HTMLElement => !!c && c.style.display !== 'none' && c.style.visibility !== 'hidden');
				const right = Math.max(0, ...shown.map((c) => c.offsetLeft + c.offsetWidth));
				el.style.width = `${right}px`;
			}
		};
		measure();
		const ro = new ResizeObserver(measure);
		ro.observe(el.parentElement ?? el);
		return () => ro.disconnect();
	});
	const runsPhrase = $derived(placesPhrase(runsAt.map((x) => { const n = tabEnv({ tier: x.tier, label: x.label }); return n === 'production' ? 'prod' : n; }), runsAt.map((x) => x.tier)));
	/* AP3: ONE baseline for every count: the builds the focus place still lacks (the tab's "N newer builds") */
	const only = $derived(newerThan(focusPlace, places));
	const builds = $derived(buildsOf(places, only));
	const stops = $derived(ledgerOf(places));
	const pins = $derived(pinnedPlaces(item?.holds ?? []));
	/* how the ledger draws each place: the model's row (Roll back stays the statement's), the Approve it owns from sm up, its pipeline toggle */
	const view = (p: PlaceHold): PlaceView => {
		const r = ownedByStatement(placeRows.find((x) => x.href === p.href) ?? rowFor(p));
		/* ?opt=film AD r3 B1: no button in a ledger row (FILM-BAR §8); the Approve lives once, on the hold's Holding line (holdApprove) */
		const approve = !phone && !film && r.action?.kind === 'approve' ? r.action : null;
		const act = rowAction(r);
		return { row: r, pinned: pins.has(p.place), approve, slipAction: r.group === 'failed' || act?.kind === 'approve' ? null : act, toggle: r.group === 'rest' ? null : () => flip(r.key), open: r.key === openKey };
	};
	/** ?opt=film r5 (Luka 2026-12-04): the strip says what the ledger says for the same place (ledger-word.ts, the one source PlaceRow prints) */
	const occupiedBuilds = $derived(new Set(stops.filter((s) => s.places.length).map((s) => s.build)));
	const ledgerOfNode = (n: Parameters<typeof hrefFor>[0]) => {
		const p = places.find((x) => x.href === hrefFor(n));
		if (!p) return null;
		const v = view(p);
		return ledgerPlace(v.row, p, v.pinned, ledgerWait(p, places, occupiedBuilds));
	};
	/** ?opt=film AD r3 B1: the Approve an approval hold carries on its Holding line: the held place's own approve action, when the viewer has one */
	const holdApprove = (h: HoldRow): { target: ReturnType<typeof approvalTarget>; href: string } | null => {
		if (h.kind !== 'approval') return null;
		for (const p of places) {
			if (!h.places.includes(p.place)) continue;
			const r = ownedByStatement(placeRows.find((x) => x.href === p.href) ?? rowFor(p));
			if (r.action?.kind === 'approve') return { target: approvalTarget(r, scenario), href: actionHref(r.action) };
		}
		return null;
	};
	/* r5 sidebars (Luka 2026-11-30: "app overview had some sidebar before which was actually good"): the side column's three cards, restored from
	   before c08aba4c1. Holding only while something holds (no "Nothing held" card), the 7-day Summary only when the week had a deploy. */
	const gateRows = $derived(holdRows(gates, places, heldAnywhere(places), name, pins, pinnedVersion(item?.holds ?? [])).filter((r) => r.holding && (r.kind === 'pin' || r.kind === 'paused' || r.held.length > 0)));
	/* ?opt=film (AD r1: one fact once): the side column lists only the holds the banner does not already state. The failing place's
	   health hold is the failure banner's; a hold the held banner's headline names ("Held by payments-svc in staging") is the banner's. */
	const filmHolds = $derived(gateRows.filter((r) => !(failRow && r.kind === 'health') && !(waitBanner && String(heldHeadline ?? partsC[0] ?? '').includes(r.name))));
	const placeOfRollout = (r: Rollout) => places.find((x) => x.href.endsWith(`/${encodeURIComponent(r.metadata?.namespace ?? '')}/${encodeURIComponent(r.metadata?.name ?? '')}`));
	const rolloutRecovered = (r: Rollout): boolean => { const p = placeOfRollout(r); return !!p && failureRecovered(p.href); };
	/* the Summary's Last failure reads the ledger row's own failure age (one failure, one age) */
	const rolloutFailureSince = (r: Rollout): string | null => { const p = placeOfRollout(r); return p ? failureSinceAt(p.href) : null; };
	const SPARK_DAYS = 7;
	const deploys7d = $derived.by(() => {
		const end = $now.getTime(), start = end - SPARK_DAYS * 86_400_000;
		let n = 0;
		for (const r of live) for (const h of r.status?.history ?? []) { const t = h.timestamp ? new Date(h.timestamp).getTime() : NaN; if (t >= start && t <= end) n++; }
		return n;
	});
	const current = $derived.by(() => { const h = (focus?.href ?? '').split('/').filter(Boolean); return h[0] === 'rollouts' ? { ns: h[2], name: h[3] } : null; });

	/* the wait line (a waiting or held app): the Facia lead's words, from the same helpers */
	const holds = $derived(item ? appHolds(item, scenario) : []);
	/* the app's outcome as TYPED causes (a promotion hold keeps its label): `parts` is their plain text, for every test and sink; the banner draws `partsC` */
	const factLineC = $derived<Cause[]>(item && item.approval && holds.some((h) => h.approval) ? [] : item ? [item.factCause] : []);
	const outcomeC = $derived<Cause[]>([...factLineC, ...holds.filter((h) => !item?.fact.includes(h.text)).map((h) => h.parts)].flatMap((c) => splitCause(c, ' · ')));
	const apprText = $derived(appr?.text ?? holds.find((h) => h.approval)?.text ?? '');
	const partsC = $derived<Cause[]>(appr ? [[apprText], ...(item?.approval ? [] : item ? [item.factCause] : [])] : item?.group === 'quiet' ? [item.factCause] : outcomeC);
	const parts = $derived(partsC.map(causeText));
	/* the held cause and the app's own fact can both carry the hold's sentence ("Held by X in prod"): the banner says it once, in the title; the message keeps what is new (the clause) */
	/* more than one cause holds the app: the headline counts the places held by ANY of them (the chip's own set), the message lists each cause once */
	const heldBannerOf = $derived(!appr && item && item.group !== 'quiet' ? heldBanner(item, holds) : null);
	const heldHeadline = $derived(heldBannerOf?.title ?? null);
	const cause = $derived<string | Cause | null>(heldBannerOf ? heldBannerOf.message : causeLineOf(partsC));
	const waitsOnApproval = $derived(!!stateRow && stateRow.group === 'approval');
	const waitAct = $derived(waitsOnApproval && stateRow ? rowAction(stateRow) : null);
	/* AP13: the statement says what waits and who can release it, once; "Nothing promotes itself until someone approves it" is the tab banner's sentence and is not repeated here */
	/* apps-10 AR3: ONE short sentence for every waiting app, whoever can approve (checkout-edge and payments-core say the same) */
	/* apps-10 AR5: a Checking focus place says Checking (+ the tab's clock), as the pill and the strip do */
	const checkingNow = $derived(waitsOnApproval && !!stateRow && tabPill({ href: stateRow.href }).word === 'CHECKING');
	const checkLeft = $derived(checkingNow && stateRow ? checkClock({ href: stateRow.href, state: 'checking', group: 'rest' } as never) : null);
	/* round 2 B5: the count is what the place's hold refuses HERE (heldHere), not every candidate queued for it */
	const heldN = $derived(stateRow ? (heldHere(stateRow.href)?.count ?? null) : null);
	const waitMessage = $derived(checkingNow ? (checkLeft ?? 'The health checks are running.') : waitsOnApproval ? approvalMessage(heldN, places.find((p) => p.href === stateRow?.href) ?? null, places) : cause);

	/* the statement = the Apps tile's own: the failing place (the lead, else the first), its check line, Roll back (+ Retry, as the tab offers) + Open rollout */
	const failRow = $derived(byFailRank(failing)[0] ?? null);
	/* the rollout Overview banner's own lines, Details and class glyph (view-models/health-failures.ts bannerEvidence): the age is in the message, as there */
	const failEv = $derived(failRow?.failure?.pool ? bannerEvidence(failRow.failure.pool, failRow.failure.pendingN ?? 0, failRow.failure.since ? formatTimeAgoCompact(failRow.failure.since, $now) : null) : null);
	const failCheck = $derived(failRow?.failure ? { name: failRow.failure.check ?? failRow.failure.line, message: failRow.failure.check ? (failRow.failure.message ?? undefined) : undefined } : null);
	const failAct = $derived(failRow ? rowAction(failRow) : null);
	/* ?opt=film: the banner's line is the observation ("HighErrorRate firing") or the check's message; the HealthCheck resource name ("shipping-api-high-error-rate ·") stays in Details */
	const filmCheck = $derived.by(() => {
		const c = failEv ? failEv.check : failCheck ?? undefined;
		if (!film || !c) return c;
		if ((failEv ? failEv.observations : failRow?.failure?.observations)?.length || failEv?.message) return undefined;
		return { ...c, name: undefined };
	});
	/* the one order of a failed place's actions (view-models/failure-actions.ts): a recovered failure retries first, a failing one rolls back first */
	const failActs = $derived.by(() => {
		if (!failRow) return { primary: undefined, secondary: [] as Act[] };
		return failureActs<Act>(failureRecovered(failRow.href), {
			rollback: failAct ? { label: 'Roll back', onclick: () => pressRollback(failRow), icon: UndoOutline, key: 'rollback', ...(rollbackOwnedReason(failRow.href) ? { disabled: true, title: rollbackOwnedReason(failRow.href)! } : {}) } : null,
			retry: { label: retry === 'done' ? 'Retry started' : retry === 'error' ? 'Retry failed' : 'Retry', onclick: () => retryDeploy(failRow), busy: retry === 'busy', icon: RefreshOutline, key: 'retry' },
			rest: [{ label: 'Open rollout', href: failRow.href, after: true, key: 'open-rollout' }]
		});
	});
	/* Roll back opens its confirm HERE, as Retry does and as the rollout tabs' headers do (the same host, `RolloutHeaderFlows`): Cancel leaves you on the app page. */
	let rollbackRequest = $state(0);
	let rollbackHref = $state('');
	function pressRollback(r: TRow | null) {
		if (!r) return;
		rollbackHref = r.href;
		rollbackRequest++;
	}
	const rollbackPath = $derived(rollbackHref.split('/').filter(Boolean));
	let retry = $state<'idle' | 'busy' | 'done' | 'error'>('idle');
	/* the rollout tabs' own toasts: "Retry started · <build> · Check restarted" with View logs, or "Failed to retry: <reason>" */
	let retryToast = $state<{ tone: 'success' | 'danger'; message: string; description: string; logsHref: string } | null>(null);
	let retryToastOpen = $state(false);
	// a success toast belongs to the app it was about
	$effect(() => {
		void name;
		untrack(() => (retryToastOpen = false));
	});
	const hideRetryToast = toastHideTimer(() => (retryToastOpen = false));
	function announceRetry(t: NonNullable<typeof retryToast>, about: Rollout | null = retryRollout ?? null) {
		// a failure is reported app-wide, naming the rollout and its place, and waits to be dismissed; only successes are page-local
		if (t.tone === 'danger') {
			const env = about ? environments.find((e) => rolloutMatchesEnvironment(about, e)) : undefined;
			reportFailure(rolloutFailureTarget(about, env?.spec?.environment ?? null, env ? siteOf(env) : null), t.message);
			return;
		}
		retryToast = t;
		retryToastOpen = true;
		hideRetryToast(t.tone);
	}
	/** The Retry button was disabled while the request ran, so focus fell to <body> (or stayed on a dialog that is gone): put it back on Retry through the label swap. */
	async function restoreRetryFocus() {
		await tick();
		const a = document.activeElement;
		if (!a || a === document.body || a.closest('dialog')) document.querySelector<HTMLElement>('[data-action="retry"]')?.focus();
	}
	/** Posts the retry and reports the result in a toast (Retry never asks first). */
	async function postRetry(r: TRow) {
		const p = r.href.split('/').filter(Boolean);
		retry = 'busy';
		try {
			const res = await fetch(apiPath(p[1], `/rollouts/${p[2]}/${p[3]}/retry`), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kruiseRolloutName: '', testAction: '' }) });
			if (!res.ok) throw new Error(await failureText(RETRY_FAILED, res));
			retry = 'done';
			announceRetry({ tone: 'success', message: 'Retry started', description: `${retriedVersion ?? r.app} · Check restarted`, logsHref: `${r.href.replace(/\/$/, '')}/logs` });
		} catch (e) {
			retry = 'error';
			announceRetry({ tone: 'danger', message: retryFailureText(e), description: '', logsHref: '' });
		}
		await restoreRetryFocus();
		setTimeout(() => (retry = 'idle'), 3000);
	}
	const hrefFor = (n: { card: unknown }) => (n.card as { href?: string }).href ?? '';

	/* ── the live rollouts: ONLY for the rail's histories and the Deploy dialog ── */
	const query = createQuery(() => rolloutsListQueryOptions({ options: { staleTime: 10_000, refetchInterval: 15_000 } }));
	const clusterQuery = createQuery(() => clusterInfoQueryOptions());
	/* the same name in the same namespace of two clusters is two rollouts: a stamped rollout must match the path's cluster (a Deploy or Retry aimed at the other one is the defect); an unstamped one (single-cluster install) matches by namespace and name, without waiting on clusterInfo */
	const live = $derived.by<Rollout[]>(() =>
		rolloutsAtPaths(query.data?.rollouts?.items ?? [], (item?.placeList ?? []).map((p) => p.href))
	);
	const environments = $derived(query.data?.environments?.items ?? []);
	/* Retry never asks, as on the rollout Overview: it re-runs the checks of the build already here, so a press posts at once */
	let retryFor = $state<TRow | null>(null);
	const retryRollout = $derived.by(() => {
		const r = retryFor;
		if (!r) return null;
		return findRolloutByPath(live, r.href);
	});
	const retriedVersion = $derived.by(() => {
		const v = retryRollout?.status?.history?.[0]?.version;
		return v ? getDisplayVersion(v) : null;
	});
	function retryDeploy(r: TRow) {
		retryFor = r;
		void postRetry(r);
	}

	/* ── Deploy (ChangeVersionModal, as the product offers it) ── */
	let modalOpen = $state(false);
	let modalRollout = $state<Rollout | null>(null);
	let modalVersion = $state<string | null>(null);
	let modalExplanation = $state('');
	let modalCluster = $state<string | undefined>(undefined);
	function openDeploy(pl: PlaceHold, buildId: string) {
		const r = findRolloutByPath(live, pl.href);
		if (!r) return;
		const cand = (releaseCandidates(r) ?? []).find((c) => c.tag === buildId || shortBuild(c.version ?? c.tag ?? '') === buildId);
		modalRollout = r;
		modalVersion = cand?.tag ?? null;
		modalExplanation = `Deploy ${buildId} to ${pl.place}.`;
		modalCluster = pl.href.split('/').filter(Boolean)[1] || clusterQuery.data?.name || undefined;
		modalOpen = true;
	}
	/* banner v2 (?banner=v2): the wait statement's kind and facts. Every hold of THIS app (its places' causes + its pins) decides the kind: approval leads, then window, dependency, promotion, check; the rest go under Also */
	const waitAnatomy = $derived.by(() => {
		if (!item) return undefined;
		const w = stateRow ? whereOfRows([stateRow]) : { tiers: [] as string[], place: null };
		if (checkingNow) return bannerAnatomy({ kind: 'checking' });
		const mine = heldCauses(scenario).filter((h) => h.rows.some((r) => r.app === item.app)).map((h) => holdOfCause({ ...h, rows: h.rows.filter((r) => r.app === item.app) }, (r) => ago(waitClock(r, scenario))));
		const pins = item.holdCauses.map(causeText).filter((t) => /^Pinned/.test(t)).map(holdOfPin);
		const all = [...mine, ...pins];
		if (waitsOnApproval && !all.some((h) => h.kind === 'approval')) all.unshift({ kind: 'approval', tiers: w.tiers, place: w.place, age: stateRow ? ago(waitClock(stateRow, scenario)) : null });
		return all.length ? heldAnatomy(all, { where: false }) : undefined; /* the app page draws its places: no Where */
	});
	/* banner v2: the failure statement (the page names the app: no App fact) */
	const failAnatomy = $derived(failRow ? bannerAnatomy({ kind: failRow.failure?.recovered ? 'check-failed' : failingNowAt(failRow.href) ? 'check-failing' : failRow.failure?.check ? 'check-failed' : 'deploy-failed', check: failRow.failure?.check ?? null, measured: failRow.failure?.recovered ? null : measuredOf(failRow.failure?.observations?.[0]), result: failRow.failure?.recovered ? null : (failRow.failure?.message?.split(/;\s/)[0] ?? null), version: failRow.version, age: failRow.failure?.since ? formatTimeAgoCompact(failRow.failure.since, $now) : null }) : undefined);
	/** the wait / held statement above the ledger is showing (it names the hold) */
	const waitBanner = $derived(!!item && !failRow && item.group !== 'quiet' && !!parts[0] && (waitsOnApproval || /^(Waits|Pinned|Held)/.test(String(parts[0]))));
</script>

{#if !item}
	<div class="w-full px-4 py-6 sm:px-6">
		<NotFound eyebrow="App" title={name} headline="This app does not exist" nextStep="No rollout references it. Pick one from the list of apps." backHref={href('/apps')} backLabel="Back to apps" />
	</div>
{:else}
	<div class="w-full px-4 py-6 sm:px-6" data-app-detail data-truth-kind="app-detail" data-truth-app={item.app} data-truth-build={build} data-truth-pill={pill?.word ?? ''} data-truth-fact={item.fact}>
		<!-- HEADER = the Facia's lead head at page scale: 24 name · 20 mono build · the tab's pill · star; meta: Avatar + commit title · newer builds, held per place · age; then the tab's strip -->
		<header class="flex min-w-0 flex-col gap-3">
			<div class="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
				<!-- ?opt=pill: the pill is the APP's state, so it sits by the app name; the build is quiet meta after the slash (default unchanged).
				     glyph + name + star never part; at phone width the pill wraps UNDER them rather than splitting the star off -->
				<span class={pillByName ? 'flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1' : 'contents'} data-app-name-group>
					<span class={pillByName ? 'flex min-w-0 items-center gap-x-3' : 'contents'} data-app-name-pair>
						<!-- a detail page's own name is its visible title (Luka 2026-12-06 "no title on this app?"): AppIdentity heading = glyph 24 + the name in the t-title role, in every mode -->
						<AppIdentity name={item.app} size={24} showRepo="never" heading />
						<StarToggle app={item.app} class="shrink-0 max-sm:!h-11 max-sm:!w-11 max-sm:-mx-2 max-sm:-my-3.5" />
					</span>
					{#if pillByName && pill}<Chip role={pill.role as never} label={pill.word.toLowerCase()} class="shrink-0" />{/if}
				</span>
				<!-- NOTHING MOVES AS STATE CHANGES: the build row is ONE line at every width. Build and pill never shrink; the "in" env chips fill the rest
				     and the whole chips that do not fit are hidden (a wrap line the fixed height clips) and counted in "+N" (the full list is its title, and
				     "All environments"). A line count that follows the state would drop the strip under it (the `done` beat: PROD · DEV · STAGING). -->
				<span class="flex min-w-0 flex-nowrap items-center gap-x-3 max-lg:basis-full lg:flex-1 lg:basis-[32rem]" data-ad-build-row>
					{#if build}<span class="t-meta text-fg-disabled max-lg:hidden" aria-hidden="true">/</span><span class="{film ? 't-code' : 't-code-lg'} min-w-0 [overflow-wrap:anywhere] {build.length > 20 ? 'max-sm:text-[13px]! max-sm:leading-5! max-sm:font-normal!' : ''} {pillByName ? 'text-fg-muted' : 'text-fg'}" title={build} data-ad-build><bdi>{#each build.split(/(?<=[.\-+_])/) as part, pi (pi)}{#if pi}<wbr />{/if}{part}{/each}</bdi></span>{/if}
					{#if pill && !pillByName}<Chip role={pill.role as never} label={pill.word.toLowerCase()} class="shrink-0" />{/if}
					<!-- exp/overview-film: the film's title row is name · star / build · pill; the "in PROD · DEV · STAGING" run chips left it (the strip below draws where the build runs) -->
				</span>
				<!-- ?opt=film (Luka 2026-12-04, "improve, don't redesign"): All environments is back; its removal was never OK'd -->
				<a href={href('/environments')} class="nav-link t-ui-sm ml-auto shrink-0 !py-0 max-sm:hidden {pipeline ? '' : 'xl:hidden'}">All environments<ChevronRightOutline class="h-3 w-3" aria-hidden="true" /></a>
			</div>
			<!-- exp/overview-film: no meta line under the title (the film has none; the Builds tab lists commits, ages and newer builds) -->
			{#if built && lane && !pipeline}
				<div class="app-strip flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1" data-app-strip>
					<div class="min-w-0 basis-full sm:flex-1 sm:basis-0" use:lagFit><PromotionLane {lane} {calm} words yours={!!stateRow?.needsYou} youCan={(n) => { const p = places.find((x) => x.href === hrefFor(n)); return !!p && !!rowFor(p).needsYou; }} mutedRest {hrefFor} {current} sites reserve recovered={(n) => failureRecovered(hrefFor(n))} failedSince={(n) => failureSinceAt(hrefFor(n))} ledger={film ? ledgerOfNode : undefined} /></div>
					<a href={href('/environments')} class="nav-link t-ui-sm shrink-0 !py-0 max-sm:mt-1 max-sm:min-h-11 max-sm:items-center sm:max-xl:hidden">All environments<ChevronRightOutline class="h-3 w-3" aria-hidden="true" /></a>
				</div>
			{/if}
		</header>
		{#if noReleases?.kind === 'no-source'}<ReleaseSourceNotice app text={noReleases.message} legacyPolicy={item?.placeList.map((p) => legacyPolicyAt(p.href)).find(Boolean) ?? null} class="mt-6 mb-4" />{/if}

		<div class="mt-4 flex flex-col gap-4">
			{#if waitBanner}
				<!-- AA4: the wait is a statement in the tab's own box: the gate sentence, the one Approve the viewer can give (the tab's destination), Open rollout -->
				<div data-ad-statement data-ad-wait>
					<StatementBanner anatomy={waitAnatomy} severity={checkingNow ? 'checking' : waitsOnApproval ? 'approval' : bannerSeverityOf(appKey)} title={checkingNow ? 'Checking' : waitsOnApproval ? approvalIn(!!stateRow?.needsYou, stateRow ? rowPlaceName(stateRow) : null) : (heldHeadline ?? partsC[0])} message={waitMessage ?? undefined}
						primary={waitAnatomy?.kind === 'held-gates' ? undefined : waitAct ? (approveAct(stateRow ? approvalTarget(stateRow, scenario) : null, { icon: CheckOutline }) ?? { label: 'Approve', href: actionHref(waitAct), icon: CheckOutline, key: 'approve' }) : undefined}
						secondary={stateRow ? [waitAnatomy?.kind === 'held-gates' ? openGatesAct(stateRow.href) : { label: 'Open rollout', href: stateRow.href, key: 'open-rollout' }] : []} />
				</div>
			{/if}
			{#if failRow}
				<div data-ad-statement>
					{#snippet failDetails()}{#if failEv}<FailureDetails pool={failEv.pool} />{/if}{/snippet}
					<StatementBanner anatomy={failAnatomy} severity="failed" title={film ? `${failedWord(!!failRow.failure?.recovered)} in ${filmPlaceName(failRow)}` : 'Deployment failed'} recovered={!!failRow.failure?.recovered} check={filmCheck} observations={failEv ? failEv.observations : failRow.failure?.observations} message={failEv?.message} footnoteLabel={failEv ? 'Details' : undefined} footnoteBody={failEv ? failDetails : undefined}
						primary={failActs.primary} secondary={failActs.secondary} />
				</div>
			{/if}

			{#if history}
				<!-- History tab (deploy-history r1): this app's change ledger, the same Shipped body /changes/shipped draws, scoped to the app -->
				<Shipped app={item.app} state={scenario} />
			{:else if pipe}
				<!-- Progress tab: ONE card, full width: the release rail (2+ in flight) beside the canvas of the selected release -->
				<Stages stages={pipe} {release} {rail} class="min-w-0" />
			{:else}
			<!-- r5 sidebars (Luka 2026-11-30): the ledger, and beside it a FLUID side column (3fr / 2fr, grows with the screen, never a fixed track) with
			     DIFFERENT content: what holds, the week, the recent events. Below a ~1100px body the side column follows the ledger. -->
			<div class="app-body"><div class="app-split" data-layout="aside-fluid" data-layout-reason="app context: holds, the week, recent events beside the ledger">
				<div id="regions" class="app-places min-w-0 scroll-mt-16" class:app-owned={!!failRow}>
					<AppBuilds {film} buildOpen={filmBuildOpen} {stops} {places} {view} {phone} nested hs={scenario} noReleases={noReleases?.label ?? ''} fromHistory={!!noReleases} onDeploy={openDeploy} />
				</div>
				<aside class="app-side flex min-w-0 flex-col gap-4" aria-label="{item.app} context" data-app-rail>
					<!-- AD r5 (2), only with ?opt=lean until Luka OKs it: a single hold the held banner already names is not said again here -->
					{#if film}{#if filmHolds.length}<AppGates rows={filmHolds} {film} approveOf={holdApprove} />{/if}{:else if gateRows.length > 1 || (gateRows.length === 1 && !(lean && waitBanner))}<AppGates rows={gateRows} {film} />{/if}
					<!-- TIME TO PROD in the rail after the live holds (R3-DES-8): a look-back figure never pushes the live state down, the change page's place -->
					{#if ttpMedian}<TimeToProd vm={ttpMedian.vm} rollupKey={TTP_PHRASE} qualifier={ttpMedian.qualifier} rollupValue={fmtSpan(ttpMedian.vm.toProdMs ?? 0)} trend={ttpMedian.trend} />{/if}
					{#if film || deploys7d > 0}<AppPulse {film} deploys={deploys7d} days={SPARK_DAYS} rollouts={live} recoveredOf={rolloutRecovered} sinceOf={rolloutFailureSince} />{/if}
					<!-- ?opt=film (Luka 2026-12-04, "improve, don't redesign"): Recent activity is back in film too; its removal (AD r2) was never OK'd -->
					<AppActivity rollouts={live} {environments} recoveredOf={rolloutRecovered} limit={6} {film} allHref={film ? href(`/activity?app=${encodeURIComponent([...new Set(live.map((r) => r.metadata?.name).filter(Boolean))].join(','))}`) : undefined} />
				</aside>
			</div></div>
			{/if}
		</div>
	</div>

	{#snippet retryLogs()}<a href={retryToast?.logsHref} class="nav-link shrink-0">View logs</a>{/snippet}
	<Toast bind:open={retryToastOpen} tone={retryToast?.tone ?? 'info'} message={retryToast?.message ?? ''} description={retryToast?.description ?? ''} action={retryToast?.tone === 'success' ? retryLogs : undefined} />
	{#if rollbackRequest > 0}
		{#key rollbackHref}
			<RolloutHeaderFlows cluster={rollbackPath[1] ?? ''} namespace={rollbackPath[2] ?? ''} name={rollbackPath[3] ?? ''} request={0} {rollbackRequest} />
		{/key}
	{/if}
	<ChangeVersionFlow bind:open={modalOpen} rollout={modalRollout} isPinVersionMode={false} initialSelectedVersion={modalVersion} initialExplanation={modalExplanation} cluster={modalCluster ?? ''} onError={(m) => announceRetry({ tone: 'danger', message: m, description: '', logsHref: '' }, modalRollout)} />
{/if}

<style>
	/* r5 sidebars: ledger + fluid side column from a ~1100px body (1440 viewport); the side is 2fr of 5 (the rollout tab's own split), so it grows with the screen */
	.app-body { container: appbody / inline-size; min-width: 0; }
	/* the Places card's own width decides its pane layout (it is 2fr of the body beside the side column) */
	.app-places { container-type: inline-size; }
	.app-split { display: flex; flex-direction: column; gap: 16px; }
	@container appbody (min-width: 1080px) { .app-split { display: grid; grid-template-columns: minmax(0, 3fr) minmax(0, 2fr); align-items: start; } .app-side { position: sticky; top: 24px; } }
	/* the strip is the page's drawing: it takes the row (the bare lane keeps natural width on the Overview; here it stretches) */
	@media (min-width: 640px) { .app-strip :global(.lane--bare .lane-chain) { width: 100%; } }
	/* apps-11 AS7: the opened place's facts span the pane — a wide pane (the 1920 Places card is ~1150px) lays the two fact lists side by side (the tab's facts grid), never a 400px column in a 800px void */
	@container (min-width: 1000px) {
		.app-places :global(.sw-compact .sw-pane) { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); grid-template-areas: 'info info' 'b1 b2' 'act act'; column-gap: 32px; align-content: start; }
	}
</style>
