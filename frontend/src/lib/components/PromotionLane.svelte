<svelte:options runes={true} />

<script lang="ts">
	import { siteCount, prodCountPhrase } from '$lib/view-models/regions';
	/**
	 * ONE APP'S PROMOTION LANE: the Lane view-model (where each build is, what is moving, held or failing, per environment) MAPPED to
	 * `EnvRow` cells. This file draws no box: the box, the connector, the size step and the "you are here" highlight are EnvRow's, the
	 * same component the repo cards and the ask cards use (r39 follow-up, owner 2026-11-08: one environment row, never stretched).
	 *
	 * ROLE: the rollout tab's header lane (links; `youAreHere` highlights the page's own environment), the Apps tile's row (`fill`, no
	 * links: the tile is the link), the app page's header strip.
	 * A healthy box says only its name and its lag; a box that needs reading adds the state mark and word in the state's ink. A prod set
	 * of several regions is ONE box: the worst region's mark and word, the region when exactly one, and "k of N regions".
	 */
	import { severityRank } from '$lib/view-models/severity';
	import { waveOptOf, worstSiteIndex } from '$lib/view-models/wave-mark';
	import { page } from '$app/state';
	import { type Lane, type LaneNode, type NodeState, type Tier } from '$lib/view-models/promotion-lanes';
	import { TIERS_WITH_OTHER } from '$lib/view-models/sites-waves';
	import { shortenVersion, formatTimeAgoCompact } from '$lib/utils';
	import { splitEnvName } from '$lib/env-badge';
	import { getEnvironmentThemeStyle } from '$lib/environment-theme';
	import { lagLabel } from '$lib/view-models/env-rank';
	import EnvRow, { type EnvCell, type EnvSite } from '$lib/components/EnvRow.svelte';
	import type { SiteState } from '$lib/components/SiteMark.svelte';
	import { approvalWord, failedWord, stateWord } from '$lib/components/new/state-words';
	import { toneInk } from '$lib/view-models/state-tone';
	import type { Bead } from '$lib/view-models/bead';

	let {
		lane,
		tiers,
		hrefFor,
		current = null,
		youAreHere = false,
		fill = undefined,
		beads = undefined,
		words = false,
		yours = false,
		youCan = undefined,
		quietNoReleases = false,
		sites = false,
		reserve = false,
		recovered,
		failedSince,
		rolledBack,
		film = false,
		ledger = undefined
	}: {
		lane: Lane;
		/** Restrict / order the boxes; defaults to this lane's own tiers. */
		tiers?: Tier[];
		hrefFor: (n: LaneNode) => string;
		/** The rollout this page is about (picks which prod region a prod box names). */
		current?: { ns: string; name: string } | null;
		/** The rollout tab only: highlight `current`'s box. Every other page stays neutral. */
		youAreHere?: boolean;
		/** The card-scale row (Apps tiles): no links (the tile is the link); `M` a tile, `L` the lead tile. Unset = the tab's row (L, links). */
		fill?: 'L' | 'M';
		/** Beads drawn inside the box a change reached (design specimens). */
		beads?: (n: LaneNode) => Bead[];
		/** Accepted for call-site compatibility; boxes are neutral, so nothing reads it. */
		calm?: boolean;
		words?: boolean;
		/** the viewer can give the approval this lane waits on: its box says "Needs your approval" (approvalWord) instead of "Waiting for approval"; only with `words` (with `reserve` the box says "Waiting" and the title, picker row and banner say the long form) */
		yours?: boolean;
		/** per box: can the viewer give THIS place's approval (a lane can hold several, one of them the viewer's); overrides `yours` for the mark and the word of that box */
		youCan?: (n: LaneNode) => boolean;
		mutedRest?: boolean;
		/** the rollout page says "no releases" once, in its Newer builds card: the boxes keep their names and stay silent */
		quietNoReleases?: boolean;
		/** change-strip r1 (App view, Rollout overview): every box draws its SITES as marks in wave order and lets you pick one (EnvRow `sites`);
		 *  a multi-site box drops its region and "k of N regions" (the marks say it) and keeps its state word */
		sites?: boolean;
		/** NOTHING MOVES AS STATE CHANGES (App view, Rollout overview): every box reserves the width of the widest state word and says "Deployed" quietly when healthy, so a word appearing moves no box */
		reserve?: boolean;
		/** a failed place whose checks are all OK again: the box says "Failed", not "Failing" (state-words `failedWord`). Unknown reads as Failing. */
		recovered?: (n: LaneNode) => boolean;
		/** when a failed place's failure began (ISO), the age its box prints instead of the deploy's; null/unknown falls back to the deploy's */
		failedSince?: (n: LaneNode) => string | null;
		/** the controller rolled this place back inside the last 24h (`rolledBackAt`, the banner's own `rolledBackFresh`): a calm box says "Rolled back" in amber, as the app card, its pill and the /rollouts row do, never a quiet "Deployed" */
		rolledBack?: (n: LaneNode) => boolean;
		/** exp/overview-film, the rollout Overview only: the hero film's strip. The box this page is about says ITS OWN place's word (never the
		 *  tier's worst), no box prints a lag, and EnvRow draws the film look (raised current box, longer joins). Every other caller is untouched. */
		film?: boolean;
		/** app page `?opt=film` (Luka 2026-12-04: "the strip must use the same word as the ledger for the same place"): what the app's ledger
		 *  row says and draws for this place (`ledger-word.ts`). With `sites`, a box then draws one mark per state family with its count (EnvRow
		 *  `tally`), prints the word most of its places say ("Healthy" for places at rest on any build), and its picker rows say the ledger's
		 *  words. Unset everywhere else. */
		ledger?: (n: LaneNode) => { word: string; mark: SiteState; recovered: boolean } | null;
	} = $props();
	const size = $derived<'L' | 'M'>(fill ?? 'L');
	const linked = $derived(!fill);

	const cols = $derived<Tier[]>(
		tiers?.filter((t) => lane.byTier[t]?.length) ?? ([...TIERS_WITH_OTHER] as Tier[]).filter((t) => lane.byTier[t]?.length)
	);


	const isCurrent = (n: LaneNode) => !!current && n.card.ns === current.ns && n.card.name === current.name;

	const WORD: Record<NodeState, string> = { failed: 'Failing', stuck: 'Stuck', deploying: 'Deploying', checking: 'Checking', paused: 'Paused', held: 'Held', behind: '', newest: '', none: '' };
	/** a healthy box (behind / newest) says no word: its name and its lag are the whole statement */
	const mine = (n: LaneNode) => (youCan ? youCan(n) : yours);
	const wordOf = (n: LaneNode) => (n.state === 'held' && n.card.heldCause === 'person' ? (words ? approvalWord(mine(n)) : 'Waiting') : n.state === 'failed' ? failedWord(recovered?.(n) ?? false) : WORD[n.state]);
	/** nothing moves as state changes: every strip box reserves the width of the widest word IT can say (EnvRow `wordSlot`). The strip's approval
	 *  word is always the short one ("Waiting"); "Needs your approval" stays in the title, the picker and the ask banner. */
	const WORD_SLOT = [...new Set([...Object.values(WORD), 'Failed', 'Waiting', 'Rolled back', 'Deployed', ...(ledger ? ['Healthy'] : [])].filter(Boolean))];
	/** the title says the full approval word the box shortens */
	const longWord = (n: LaneNode) => (wordOf(n) === stripWord(n) ? '' : ' · ' + wordOf(n));
	/** a calm place the controller rolled back less than a day ago (a place that is failing, held or in flight says that instead) */
	const rolledBackNow = (n: LaneNode) => (n.state === 'behind' || n.state === 'newest') && !!rolledBack?.(n);
	const stripWord = (n: LaneNode) => (rolledBackNow(n) ? 'Rolled back' : n.state === 'held' && n.card.heldCause === 'person' ? 'Waiting' : n.state === 'failed' ? wordOf(n) : WORD[n.state] || (n.state === 'none' ? '' : 'Deployed'));
	/** a healthy box says "Deployed" quietly (the picker's word) so the reserved slot is not an empty tail */
	/** a recovered failure (failed, every check OK again) says "Failed" in neutral ink beside its ring; failing now keeps the danger ink */
	const inkOf = (n: LaneNode) => toneInk(n.state === 'failed' && !!recovered?.(n) ? 'recovered' : n.state);
	const stripInk = (n: LaneNode) => (rolledBackNow(n) ? toneInk('held') : WORD[n.state] ? inkOf(n) : 'text-fg-subtle');
	const MARKED = new Set<NodeState>(['failed', 'stuck', 'held', 'deploying', 'checking', 'paused']);
	const markOf = (n: LaneNode): EnvCell['mark'] =>
		rolledBackNow(n) ? { state: 'rolledBack' } : n.state === 'held' && n.card.heldCause === 'person' && mine(n) ? { state: 'approval-yours' } : MARKED.has(n.state) ? { state: n.state as 'failed' | 'stuck' | 'held' | 'deploying' | 'checking' | 'paused', recovered: n.state === 'failed' && !!recovered?.(n) } : undefined;
	const prodWorst = $derived(lane.prod.reduce<LaneNode | null>((b, n) => (!b || severityRank(n.state) < severityRank(b.state) ? n : b), null));

	const STATE_NOUN: Record<NodeState, string> = { failed: 'failing', stuck: 'stuck', deploying: 'deploying', checking: 'checking', paused: 'paused', held: 'held', behind: '', newest: '', none: '' };
	/** The prod cell's tooltip: every site with its state word and build, under its wave (leader marked) once the tier has more than one wave. */
	const prodTitle = (ns: LaneNode[]) => {
		const waves = [...new Set(ns.map((r) => r.card.wave ?? 1))];
		const line = (r: LaneNode) =>
			`${r.env}${r.card.role === 'Leader' && ns.filter((x) => (x.card.wave ?? 1) === (r.card.wave ?? 1)).length > 1 ? ' (leader)' : ''}: ${wordOf(r) || 'Healthy'}${r.card.version ? ` · ${shortenVersion(r.card.version)}` : ''}`;
		return waves.length < 2
			? ns.map(line).join('\n')
			: waves.map((w) => `wave ${w}\n` + ns.filter((r) => (r.card.wave ?? 1) === w).map((r) => '  ' + line(r)).join('\n')).join('\n');
	};
	/** " · wave 2" once the tier has more than one wave, so the place says where it stands in the rollout order. */
	const waveSuffix = (ns: LaneNode[], n: LaneNode) =>
		new Set(ns.map((r) => r.card.wave ?? 1)).size > 1 ? ` · wave ${n.card.wave ?? 1}` : '';
	/** A count only when it informs: "1 of 3 regions" while some need attention, "3 regions" when all are fine. */
	function prodDetail(ns: LaneNode[], worst: LaneNode): string {
		return prodCountPhrase(ns.map((n) => n.env), STATE_NOUN[worst.state] ? ns.filter((r) => r.state === worst.state) : null);
	}
	/** The one region needing attention, when exactly one does (shown where there is room). */
	function prodRegion(ns: LaneNode[], worst: LaneNode): string {
		return STATE_NOUN[worst.state] && ns.filter((r) => r.state === worst.state).length === 1 ? worst.env : '';
	}
	/** a place without releases has no currency: a plain box would read as current, so it says so in the fact slot (same slot as "1 behind") */
	const noRel = (n: LaneNode) => n.state === 'none' && !!n.noReleases;
	function cellOf(n: LaneNode): EnvCell {
		return {
			key: n.tier === 'prod' ? 'prod' : n.env,
			label: n.env,
			href: linked ? hrefFor(n) : undefined,
			current: youAreHere && isCurrent(n),
			title: `${n.card.envDisplay || n.env}: ${n.card.version ?? 'no build'}${n.behind > 0 ? ` · ${lagLabel({ builds: n.behind })} the newest` : ''}${noRel(n) ? ' · no releases' : ''}${reserve ? longWord(n) : ''}`,
			style: n.card.theme ? getEnvironmentThemeStyle(n.card.theme) : undefined,
			mark: markOf(n),
			...(reserve
				? { word: stripWord(n) || undefined, wordSlot: WORD_SLOT, wordInk: stripInk(n) }
				: {
						word: wordOf(n) || undefined,
						wordShort: n.state === 'held' && n.card.heldCause === 'person' && words ? (stateWord('approval', { compact: true }) ?? undefined) : undefined,
						wordInk: inkOf(n)
					}),
			hot: MARKED.has(n.state),
			fact: n.behind > 0 ? (size === 'M' ? `${n.behind} behind` : lagLabel({ builds: n.behind })) : noRel(n) && !quietNoReleases ? 'no releases' : undefined,
			factKind: 'lag',
			beads: beads?.(n)
		};
	}
	function prodCellOf(ns: LaneNode[], worst: LaneNode): EnvCell {
		const cur = ns.find(isCurrent);
		const shown = cur ?? worst;
		const region = cur ? `${splitEnvName(cur.env).place ?? cur.env}${waveSuffix(ns, cur)}` : prodRegion(ns, worst) ? `${prodRegion(ns, worst)}${waveSuffix(ns, worst)}` : undefined;
		return {
			...cellOf(shown),
			key: 'prod',
			label: 'prod',
			current: youAreHere && !!cur,
			title: prodTitle(ns),
			style: ns[0].card.theme ? getEnvironmentThemeStyle(ns[0].card.theme) : undefined,
			region,
			fact: prodDetail(ns, shown),
			factKind: 'detail'
		};
	}

	/* change-strip r1: the tier's sites for EnvRow, in topology order (wave, leader, name), never by state */
	const SITE_STATE: Record<NodeState, SiteState> = { failed: 'failed', stuck: 'stuck', deploying: 'deploying', checking: 'checking', paused: 'paused', held: 'held', behind: 'done', newest: 'done', none: 'notaffected' };
	const siteName = (n: LaneNode) => (n.card.site && n.card.site !== 'default' ? n.card.site : n.tier === 'prod' ? (splitEnvName(n.env).place ?? n.env) : n.env);
	/* the picker row speaks as the Change page's does: the state word, then the currency ("Deployed · 2 builds behind") */
	const siteWord = (n: LaneNode) => ledger?.(n)?.word || wordOf(n) || (rolledBackNow(n) ? 'Rolled back' : noRel(n) ? 'No releases' : 'Deployed');
	const siteDetail = (n: LaneNode) => (noRel(n) || n.state === 'deploying' || n.state === 'checking' || n.state === 'paused' ? undefined : n.behind > 0 ? lagLabel({ builds: n.behind }) : 'Up to date');
	/** the age a box prints: a failed place's is when its failure began, every other state's the deploy's */
	const asideOf = (n: LaneNode): string | undefined => {
		const at = (n.state === 'failed' ? failedSince?.(n) : null) ?? n.card.timestamp;
		return at ? formatTimeAgoCompact(at) : undefined;
	};
	function sitesOf(ns: LaneNode[]): EnvSite[] {
		const multiWave = new Set(ns.map((n) => n.card.wave ?? 1)).size > 1;
		return [...ns]
			.sort((a, b) => (a.card.wave ?? 1) - (b.card.wave ?? 1) || Number(b.card.role === 'Leader') - Number(a.card.role === 'Leader') || siteName(a).localeCompare(siteName(b)))
			.map((n) => ({
				key: `${n.card.ns}/${n.card.name}`,
				name: siteName(n),
				wave: multiWave ? (n.card.wave ?? 1) : null,
				state: ledger?.(n)?.mark ?? (rolledBackNow(n) ? 'rolledBack' : n.state === 'held' && n.card.heldCause === 'person' ? (mine(n) ? 'approval-yours' : 'approval') : SITE_STATE[n.state]),
				recovered: ledger?.(n)?.recovered ?? (n.state === 'failed' && !!recovered?.(n)),
				word: siteWord(n),
				detail: siteDetail(n),
				wordInk: inkOf(n),
				build: n.card.version ? shortenVersion(n.card.version) : undefined,
				aside: asideOf(n),
				href: hrefFor(n),
				here: youAreHere && isCurrent(n)
			}));
	}
	/** ?opt=wavemark | wavedots | wavebar: the box's ONE mark is its most urgent SITE (EnvRow / wave-mark.ts), so its word is that site's word, ranked the same way */
	const waveOpt = $derived(waveOptOf(page?.url?.searchParams));
	function siteCellOf(ns: LaneNode[]): EnvCell {
		const many = ns.length > 1;
		const sitesNow = sitesOf(ns);
		const optWorst = waveOpt && many ? ns.find((n) => `${n.card.ns}/${n.card.name}` === sitesNow[worstSiteIndex(sitesNow)]?.key) : undefined;
		const worst = optWorst ?? ns.reduce((b, n) => (severityRank(n.state) < severityRank(b.state) ? n : b), ns[0]);
		const base = cellOf(worst);
		/* with one mark per node the word speaks for that mark (the worst site), never the current place's own word beside another's mark */
		const cur = youAreHere && !optWorst ? ns.find(isCurrent) : undefined;
		return {
			...base,
			key: worst.tier === 'prod' ? 'prod' : worst.env,
			label: worst.tier === 'prod' ? 'prod' : worst.env,
			href: undefined,
			title: undefined,
			mark: undefined,
			current: youAreHere && ns.some(isCurrent),
			style: ns[0].card.theme ? getEnvironmentThemeStyle(ns[0].card.theme) : undefined,
			region: undefined,
			/* `ledger` (app page film r5): no lag in the box, as the film's strip (the ledger's geometry says how far behind; text budget §7) */
			fact: film || many || ledger ? undefined : base.fact,
			...(film && cur ? { word: stripWord(cur) || undefined, wordInk: stripInk(cur) } : {}),
			...(ledger ? tallyOf(ns) : {}),
			sites: sitesNow
		};
	}
	/** `ledger`: the tier's places as state families (the ledger's mark + word), most places first (ties: the worse state first); the box
	 *  says the word of the biggest family, in neutral ink (FILM-BAR §5a) */
	const TALLY_ORDER: SiteState[] = ['failed', 'stuck', 'approval-yours', 'approval', 'held', 'checking', 'deploying', 'done', 'notreached', 'notaffected'];
	function tallyOf(ns: LaneNode[]): Pick<EnvCell, 'tally' | 'word' | 'wordInk'> {
		const fam = new Map<string, { state: SiteState; recovered: boolean; count: number; word: string; rank: number }>();
		for (const n of ns) {
			const l = ledger?.(n);
			if (!l) continue;
			const k = `${l.mark}|${l.recovered}`;
			const f = fam.get(k);
			if (f) f.count++;
			else fam.set(k, { state: l.mark, recovered: l.recovered, count: 1, word: l.word, rank: TALLY_ORDER.indexOf(l.mark) });
		}
		const fs = [...fam.values()].sort((a, b) => b.count - a.count || a.rank - b.rank);
		if (!fs.length) return {};
		return { tally: fs.map((f) => ({ state: f.state, recovered: f.recovered, count: f.count })), word: fs[0].word, wordInk: 'text-fg-muted' };
	}
	const cells = $derived<EnvCell[]>(
		cols.map((t) => {
			const ns = lane.byTier[t] ?? [];
			if (sites && linked && ns.length) return siteCellOf(ns);
			/* QA #10: a prod CELL folds several SITES; places of one site (or none) are one box with the most urgent place's state */
			if (t === 'prod' && ns.length > 1 && prodWorst && siteCount(ns.map((n) => n.env)) > 1) return prodCellOf(ns, prodWorst);
			return cellOf(t === 'prod' ? ns.reduce((b, n) => (severityRank(n.state) < severityRank(b.state) ? n : b), ns[0]) : ns[0]);
		})
	);
</script>

<EnvRow {cells} {size} variant={film ? 'film' : undefined} />
