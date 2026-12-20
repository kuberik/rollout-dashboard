<svelte:options runes={true} />

<script lang="ts">
	/**
	 * ONE ROLLOUT'S DEPENDENCY GRAPH — three layers, left to right: what it
	 * waits on → this rollout → what waits on it. The rollout Dependencies
	 * tab's centrepiece. (2026-10-05, from the owner: *"the graph is
	 * essential, except that it could've probably been better designed / laid
	 * out."*)
	 *
	 * ── NEW BY DESIGN, AND WHY NOT `DependencyNetwork` ──────────────────────
	 *
	 * Role: the local neighbourhood of ONE node, with the held edge as the
	 * first thing read. `DependencyNetwork` (the `/dependencies` canvas) is the
	 * right engine for the whole network — a services × environments matrix
	 * that needs dagre, pan and zoom — and was the tab's graph until bab0983.
	 * At one node's scale every one of those is a cost: the matrix closure
	 * drew `checkout-api`'s staging tab as ~20 boxes mostly unrelated to
	 * staging, the fit zoomed below the legibility floor, the pane scrolled
	 * inside the document, and edge labels were absolutely positioned by the
	 * library (the clipped `ents` label). A depth-1 neighbourhood always has
	 * the same three layers, so it needs no layout engine at all: a CSS grid
	 * places the boxes (no overlap by construction, text wraps instead of
	 * clipping), and an SVG overlay only draws the wires between boxes the
	 * grid already placed.
	 *
	 * What it REUSES: the data (`buildRolloutGraph` → `rolloutNeighbourhood`,
	 * the same nodes, edges and edge-state predicate `/dependencies` draws);
	 * the node anatomy (`DependencyNode`: env `Chip` + wrapping name + mono
	 * build, the focus ring); the two relation glyphs (`DependencyNetwork`'s
	 * legend: chevrons = environments, share-nodes = services); the quiet and
	 * dashed-unknown wires. The held hue is the product's `held` orange —
	 * `Chip role="held"`, `Card verdictTone="held"`, `StatusSpinner`'s held
	 * mark — the same tone the four cards beside it use for the same fact.
	 * Proportions borrow from `DependencyNode` (8px radius, 10/8 padding) and
	 * the Card body's 16px gutter.
	 *
	 * Narrow (< 672px of its own width): the layers stack vertically, and the
	 * wires become a tree spine down the left edge — each link still gets its
	 * own coloured wire and arrowhead, so a phone reads WHICH link is holding,
	 * not just a list.
	 */
	import Chip from '$lib/components/Chip.svelte';
	import {
		BanOutline,
		CalendarWeekOutline,
		ChevronDoubleRightOutline,
		HeartOutline,
		LockOutline,
		QuestionCircleOutline,
		ShareNodesOutline,
		ShieldCheckOutline,
		UserCircleOutline
	} from 'flowbite-svelte-icons';
	import Avatar from '$lib/components/Avatar.svelte';
	import { actorSrc } from '$lib/components/new/data';
	import { CLEAR_PIN_LABEL } from './pin-copy';
	import { WANTED_VERSION_OWNED_CLEAR_REASON } from '$lib/view-models/pin-hold';
	import { stateWord } from '$lib/components/new/state-words';
	import StatusMark from '$lib/components/StatusMark.svelte';
	import { StableOrder, RetainedRows } from '$lib/view-models/stable-order';
	import { holdHeight } from '$lib/smooth-height';
	import { shortEnvLabel, type EnvironmentTheme } from '$lib/environment-theme';
	import type { GraphNode } from '$lib/view-models/dependency-graph';
	import type { NeighbourLink, RolloutNeighbourhood } from '$lib/view-models/rollout-neighbourhood';
	import { withoutSupersededBoxes, type GateBox } from '$lib/view-models/rollout-gates';
	import { gateCount } from '$lib/view-models/gate-count';
	import GateLabel from './GateLabel.svelte';
	import type { GateLabel as GateLabelT } from '$lib/view-models/gate-label';
	import CauseText from './CauseText.svelte';
	import type { Cause } from '$lib/view-models/gate-label';
	import ApproveButton from '$lib/components/new/ApproveButton.svelte';
	import { ForwardStepOutline, ChevronDownOutline } from 'flowbite-svelte-icons';
	import type { SkipTarget } from '$lib/view-models/skip-rule';
	import { isCooldownRule, SKIP_COOLDOWN } from '$lib/view-models/cooldown';

	/** What a tile says about skipping its rule once (see the `skipState` prop). */
	type SkipTileState = { kind: 'pending'; build: string; waitsFor: string[] } | { kind: 'offer'; target: SkipTarget };
	import { approvalWord, ASK_LOADING } from '$lib/components/new/state-words';
	import { fade } from 'svelte/transition';
	import type { ApprovalTarget } from '$lib/components/new/data';
	import { WIRE_DASH, WIRE_STROKE, WIRE_TONE_CLASS, wireDashOffset, wireTone } from '$lib/graph-wire';
	import {
		compactWires,
		narrowWires,
		holdingFirst,
		type Wire,
		type WireIn
	} from '$lib/view-models/hood-wires';

	let {
		hood,
		themeOf = () => null,
		hrefOf = () => null,
		heldBuildsOverride,
		onClearPin = null,
		skipState = null,
		onSkipRule = null,
		approveAsk = null,
		clearPinDisabled = false,
		reconciledUpstream,
		elsewhereCountOverride,
		peerHeldByEnv,
		focusRecovered = false,
		chainWait = null,
		focusWaitsFor = null,
		approvedFacts = []
	}: {
		hood: RolloutNeighbourhood;
		themeOf?: (env: string) => EnvironmentTheme | null;
		/** Where a neighbour box links. `null` for a rollout with no page. */
		hrefOf?: (n: GraphNode) => string | null;
		/**
		 * ⭐ THE FOCUS BOX'S OWN HELD LIST, OVERRIDABLE. (2026-10-09,
		 * coordinator correction.) `hood.heldBuilds` is the GRAPH's own
		 * per-edge read (via `buildRolloutGraph`/`allDeps`), which can name a
		 * DIFFERENT build than `rollout.status.gates` does for the same
		 * rollout — measured live, `checkout-api/prod-us-east-2`: the graph
		 * attributes the contract hold to `4.43.0-43` while
		 * `promotionHoldBreakdown` (status.gates, the SAME source the
		 * Overview's "Newer builds" rows and the Change Version dialog read)
		 * says `4.43.0-43` can deploy and `4.44.0-44`/`4.45.0-45` are what
		 * wait. The "Gated by" column's own per-edge boxes are untouched —
		 * they still show the dependency/promotion split in full — only the
		 * FOCUS box's summary line takes the override, so it cannot
		 * contradict the page's own lead row and header meta one scroll
		 * away. `undefined` (the default) keeps today's behaviour for any
		 * other caller of this component.
		 */
		heldBuildsOverride?: string[];
		/** The pin box's own action: the Overview's Clear pin, one dialog. Null draws no button (no permission, or not pinned). */
		onClearPin?: (() => void) | null;
		/**
		 * ⭐ SKIP ONCE (bypass-only): what an UPSTREAM tile says about skipping its rule for one build. `gateNames` are the RolloutGates behind the
		 * tile, `label` the rule as the tile names it. `pending`: a skip is asked for and not yet used (drawn as a line, no button, whoever is
		 * looking). `offer`: the rule holds a build and the viewer may skip it (the button; only drawn when `onSkipRule` is set). Null: nothing.
		 */
		skipState?: ((gateNames: string[], label: string) => SkipTileState | null) | null;
		/** The Skip once button's action: opens the dialog for this target. Null draws no button (no permission, or permission still loading). */
		onSkipRule?: ((t: SkipTarget) => void) | null;
		/** The approval the viewer can give at this rollout (data.ts `approvalAskAt`, the one Home offers): the held approval gate says "Needs your approval" and carries Approve instead of "How to approve". Null: today's words. */
		approveAsk?: ApprovalTarget | typeof ASK_LOADING | null;
		/** The builds this place's approval gate has been given an approval for, as the place's own RolloutApprovals say it (`approvedFactOf`): "c0d3e88 · approved by wyatt" under the approval gate, held or not, so an approved build never reads as merely not held. */
		approvedFacts?: { build: string; text: string; title: string; who?: string }[];
		/** Another manager owns `spec.wantedVersion`: the same disabled state the Overview's Clear pin shows (`dashboardManagesWantedVersion`). */
		clearPinDisabled?: boolean;
		/**
		 * ⭐ THE "Gated by" COLUMN'S OWN LINKS, RECONCILED (2026-10-10 — round
		 * 4, item 1). `hood.upstream`'s per-edge `state` can disagree with
		 * `promotionHoldBreakdown`'s per-build read for the SAME gate — the
		 * live defect: the staging-first link drew "Nothing held" beside a
		 * lead row correctly naming two builds it refused. The caller passes
		 * `reconcileNeighbourhoodHolds(hood.upstream, holdBreakdown)`'s own
		 * `upstream` array; `undefined` keeps `hood.upstream` verbatim for any
		 * other caller.
		 */
		reconciledUpstream?: NeighbourLink[];
		/**
		 * ⭐ "ONE SERVICE, TWO COUNTS" (squad-rollout Lane G round 5, item A,
		 * AD ruling). A contract tile's own edge only ever reports what IT
		 * holds for the FOCUS — always "here" — while the "Waiting on" card
		 * one scroll away states the SAME provider's app-wide held count
		 * (every environment this app runs in). Measured live: canvas said
		 * "Holding 4.43.0-43" (1), "Waiting on" said "holding 3 builds"
		 * (fleet-wide) — two numbers for one provider, neither saying which
		 * scope it was. Keyed on the provider's NODE NAME (`l.node.name` for
		 * an upstream contract link), value = how many OTHER environments'
		 * builds that provider holds, beyond this one. `undefined`/absent
		 * leaves `statusLine` exactly as before (build id named, no "N
		 * elsewhere" clause) for any other caller.
		 */
		elsewhereCountOverride?: ReadonlyMap<string, number>;
		/**
		 * ⭐ "`<stage>` HELD ON `<cause>`", ONE HOP, FOR A CHAIN LINK (qa11
		 * finding, squad-rollout gates-2 follow-up). Keyed on the upstream
		 * link's own raw env name (`NeighbourLink.node.env`) — the SAME
		 * `peersByEnv`/`waitsFor` one-hop composition the Overview/Gates
		 * lead row and the "Newer builds" rows already use, just reaching
		 * the canvas. `undefined`/absent: a chain link still reads "Waits
		 * for `<env>`" with no second clause, never a guess.
		 */
		peerHeldByEnv?: ReadonlyMap<string, { state?: string; held: boolean; causeLabel: string | null }>;
		/**
		 * ⭐ "WAITS FOR `<stage>`", ON THE FOCUS BOX TOO (qa11 finding,
		 * squad-rollout gates-2 follow-up, 2026-10-11). When
		 * `heldBuildsOverride`/`hood.heldBuilds` is empty because every
		 * candidate is only chain-refused — this rollout has not reached
		 * yet, never held — "No build held here" is itself a claim this
		 * page can do better than: the caller's own `waitsFor` sentence
		 * ("Waits for staging · staging held on payments-svc") replaces it.
		 * `null` (the default) keeps "No build held here" for the
		 * genuinely calm case.
		 */
		focusWaitsFor?: string | null;
		/** the focus place's failure is over (every check OK again) but its rollout is still Failed: the focus draws the recovered ring, never the quiet green dot */
		focusRecovered?: boolean;
		/**
		 * The card's wave/site wait sentence (`RolloutCard.waveWait`), read once
		 * from blocking-story. Printed on the chain tile it names (or, when no
		 * tile carries that name, on the first chain tile) instead of "Waits for
		 * <env>".
		 */
		chainWait?: { stage: string; text: string } | null;
	} = $props();

	const focusHeldBuilds = $derived(heldBuildsOverride ?? hood.heldBuilds);
	const upstreamLinks = $derived(reconciledUpstream ?? hood.upstream);

	/** The film's two-column graph from 560px of container (the grid's own container query); the stacked list below it. */
	const COMPACT_AT = 560;

	let root = $state<HTMLDivElement | null>(null);
	let width = $state(0);
	let wires = $state<Wire[]>([]);
	/** The downstream wires' keys: only a rule this build cleared (an UPSTREAM wire) runs green; a downstream wire stays the wire ink. */
	let downKeys = $state<ReadonlySet<string>>(new Set());
	let box = $state({ w: 0, h: 0 });
	const focus = $derived(hood.focus);

	/**
	 * ⭐ A GATE BOX THAT DROPS OFF `hood.gates` STAYS, MARKED RELEASED.
	 * (2026-10-08.) A health box vanishes the instant checks pass, a window's
	 * box never vanishes (it draws even open) — but a one-off external gate
	 * CAN leave `hood.gates` the moment it stops holding anything AND no
	 * object/summary names it any more. Dropping its box mid-visit would move
	 * every row below it, exactly the jump `RetainedRows` already exists to
	 * stop for the held-builds card one level up. Reset per focus.
	 */
	const gateRetainer = new RetainedRows<GateBox>();
	const displayedGates = $derived.by<GateBox[]>(() => {
		const retained = withoutSupersededBoxes(gateRetainer.apply(focus?.id ?? '', hood.gates, (g) => g.key), hood.gates);
		return retained.map(({ row, resolved }) =>
			resolved ? { ...row, state: 'clear' as const, phrase: 'passing now', held: [] } : row
		);
	});
	/* film Gates chapter (coordinator 2026-11-29): one per tile drawn in the column, the promote-from environment included —
	   `gateCount`, the same function the header's "N of M gates holding" and the card's "x/y passed" read. */
	const gatedByCount = $derived(gateCount({ upstream: upstreamLinks, gates: displayedGates }).total);


	/**
	 * ⭐ GATE BOXES RIDE IN THE UPSTREAM ("Gated by") COLUMN, MERGED WITH THE
	 * UPSTREAM LINKS INTO ONE ORDERED LIST. (2026-10-08, the Gates tab.) A
	 * gate box is a gate with no rollout on the far end — see this
	 * component's own module doc comment below for why it is a box of its
	 * own and not a `NeighbourLink`.
	 */
	type UpItem =
		| { kind: 'link'; state: 'blocked' | 'clear' | 'unknown'; key: string; link: NeighbourLink }
		| { kind: 'gate'; state: 'blocked' | 'clear' | 'unknown'; key: string; box: GateBox };

	const STATE_ORDER = { blocked: 0, unknown: 1, clear: 2 } as const;
	/** Links before gate boxes, promotion links before contract links. */
	const typeRank = (i: UpItem) =>
		i.kind === 'gate' ? 2 : i.link.writer === 'promotion' ? 0 : 1;
	const nameOf = (i: UpItem) => (i.kind === 'link' ? i.link.node.name : i.box.title);

	function mergedUpstream(links: readonly NeighbourLink[], boxes: readonly GateBox[]): UpItem[] {
		const items: UpItem[] = [
			...links.map((l) => ({ kind: 'link' as const, state: l.state, key: l.key, link: l })),
			...boxes.map((b) => ({ kind: 'gate' as const, state: b.state, key: `gate:${b.key}`, box: b }))
		];
		return items.sort(
			(a, b) =>
				STATE_ORDER[a.state] - STATE_ORDER[b.state] ||
				typeRank(a) - typeRank(b) ||
				nameOf(a).localeCompare(nameOf(b))
		);
	}

	/**
	 * Held first on arrival, then STABLE while the page is open — see
	 * `stable-order.ts`. A hold clearing over the stream must not move the row
	 * the reader is watching. Reset per focus, so navigating re-sorts.
	 */
	const upOrder = new StableOrder();
	const downOrder = new StableOrder();
	// A live update within one focus keeps rows in place; navigating re-sorts.
	//
	// ⭐ THE ITEM COUNT RIDES THE KEY TOO. (2026-10-08) Gate boxes are not all
	// known on the same frame: `schedules`/`healthChecks` resolve a request
	// after the rollout/list payload does, so a schedule's box can arrive a
	// beat after an external gate's. Without this, `StableOrder` (correctly,
	// by its own rule) treated the late box as a brand-new row and appended
	// it after every already-held link — "Business hours" landed dead last,
	// behind a holding link, instead of beside "Release approval" where the
	// sort puts it. Folding the count into the reset key means the order
	// locks in once (arrival), not on the first INCOMPLETE frame.
	const upMerged = $derived(mergedUpstream(upstreamLinks, displayedGates));
	/**
	 * ⭐ ONE ORDER AT EVERY WIDTH. `holdingFirst`: a link or gate that holds this rollout is first, at 1440 and at 390, so the card
	 * that says why nothing moves is never the one a phone's fold slices. (It used to put held items LAST at narrow, to keep the
	 * orange trunk short; the reader's first need outranks the wire's economy.)
	 */
	const upstream = $derived(
		upOrder.apply(
			`${focus?.id ?? ''}|${upMerged.length}`,
			holdingFirst(upMerged),
			(i) => i.key
		)
	);
	const downstream = $derived(downOrder.apply(focus?.id ?? '', hood.downstream, (l) => l.key));
	const envLabel = (env: string) => shortEnvLabel(themeOf(env)) || env;

	/** the first two builds, then how many more are held (never a "+N" fold) */
	function shortList(builds: string[]): { ids: string[]; more: number } {
		return { ids: builds.slice(0, 2), more: Math.max(0, builds.length - 2) };
	}

	/** GATES, ONE COMPACT ROW EACH (Luka 2026-12-06, the film's row height): the sentence a tile used to print under its name sits behind its
	 *  state word ("Held ⌄"), opened per tile. Keyed by the tile's own key. */
	let detailOpen = $state<Record<string, boolean>>({});
	const toggleDetail = (key: string) => (detailOpen = { ...detailOpen, [key]: !detailOpen[key] });

	/**
	 * ⭐ THE STATUS LINE'S OWN 16px GLYPH (squad-rollout Lane G round 4, item
	 * 4 — the AD's own ruling: "drop the 32px discs", one 16px glyph on the
	 * status line, Railway's own anatomy). `blocked` → `held` (orange ring,
	 * pause glyph); `clear` → `newest` (the quiet success rest dot, no ring —
	 * a passing gate spends no hue); `unknown` → `checking` (the product's
	 * one mark for "not yet known").
	 */
	function markState(s: 'blocked' | 'clear' | 'unknown'): 'held' | 'passed' | 'checking' {
		if (s === 'blocked') return 'held';
		if (s === 'unknown') return 'checking';
		// film Gates chapter (2026-11-29): a rule this build cleared draws the film's passed mark (tint disc + tick), not the rest dot
		return 'passed';
	}

	function peerWord(l: NeighbourLink): string | null {
		const peer = peerHeldByEnv?.get(l.node.env);
		return peer && !peer.held ? stateWord(peer.state) : null;
	}
	/** The tile's mark: the held mark for a held peer (its line says "held on <cause>"), the peer's own verdict (checking / deploying / failing) when it has not passed the build, else the passed mark. */
	function chainMark(l: NeighbourLink): 'held' | 'passed' | 'checking' | 'deploying' | 'failed' {
		const peer = peerHeldByEnv?.get(l.node.env);
		if (peer?.held && peer.causeLabel) return 'held';
		const st = peer?.state;
		return peerWord(l) && (st === 'checking' || st === 'deploying' || st === 'failed') ? st : 'passed';
	}
	/**
	 * ⭐ "WAITS FOR `<stage>`", NEUTRAL — THE CHAIN LINK'S OWN SENTENCE
	 * (qa11 finding, squad-rollout gates-2 follow-up, 2026-10-11). A
	 * `chainPredecessor` link never reads `headline`/`statusLine` (those
	 * are the "something refuses this HERE" sentences) — this is the
	 * SAME one-hop composition `waitsFor`/the "Newer builds" rows already
	 * print: the stage name alone, plus "`<stage>` held on `<cause>`"
	 * exactly when `peerHeldByEnv` says that peer is itself really held.
	 */
	function chainLine(l: NeighbourLink): Cause | null {
		if (chainWait) {
			const first = upstreamLinks.find((x) => x.chainPredecessor);
			const named = upstreamLinks.some((x) => x.chainPredecessor && x.node.env === chainWait.stage);
			if (named ? l.node.env === chainWait.stage : l === first) return [chainWait.text];
		}
		const peer = peerHeldByEnv?.get(l.node.env);
		// The raw env name, same convention `waitsFor`/the "Newer builds"
		// rows already print ("Waits for staging"), never the Chip's own
		// abbreviated label.
		// <= 5 words (AD r1 #3): the stage is the tile's own chip, so the line names only what that stage is held on.
		if (peer?.held && peer.causeLabel) return [`Held by ${peer.causeLabel}`];
		// A peer still checking / deploying / failing its own build has NOT passed: it reads the place verdict word the app page and /rollouts print.
		const word = peerWord(l);
		if (word) return [word];
		// Reaching here means the predecessor holds nothing (no chain wait, no held peer): the build already passed it. The tile says
		// nothing more (Gatehouse: a passing tile states nothing about holding; its type is the header's » Promotion).
		return null;
	}

	/** batch4 #76: the Gates tab of a promotion label's source environment, when the upstream column has that environment's rollout; else no link. */
	function sourceGatesHref(label: GateLabelT): string | null {
		if (label.kind !== 'promotion' || !label.source) return null;
		const l = upstreamLinks.find((x) => x.node.env === label.source);
		return l ? hrefOf(l.node) : null;
	}

	/**
	 * ⭐ THE TILE'S TYPE (Gatehouse, 2026-11-12). One glyph and one word per kind of gate, from `gateMark`'s own family (`GateRecord.svelte`):
	 * the same object draws the same mark on the Overview's gate rows, the banner record and here. Never a hue: the type is the glyph + word,
	 * the colour is the state's.
	 */
	type TileType = 'promotion' | 'dependency' | 'approval' | 'window' | 'cooldown' | 'freeze' | 'check' | 'gate' | 'health' | 'pin';
	type MarkState = 'held' | 'newest' | 'passed' | 'checking' | 'deploying' | 'failed' | 'behind';
	const TYPES: Record<TileType, { icon: typeof ShieldCheckOutline; word: string }> = {
		promotion: { icon: ChevronDoubleRightOutline, word: 'Promotion' },
		dependency: { icon: ShareNodesOutline, word: 'Dependency' },
		approval: { icon: UserCircleOutline, word: 'Approval' },
		window: { icon: CalendarWeekOutline, word: 'Deploy window' },
		cooldown: { icon: CalendarWeekOutline, word: 'Cooldown' },
		freeze: { icon: BanOutline, word: 'Freeze' },
		check: { icon: ShieldCheckOutline, word: 'Check' },
		gate: { icon: QuestionCircleOutline, word: 'Gate' },
		health: { icon: HeartOutline, word: 'Health' },
		pin: { icon: LockOutline, word: 'Pin' }
	};
	const linkType = (l: NeighbourLink): TileType => (l.writer === 'contract' ? 'dependency' : 'promotion');
	function boxType(b: GateBox): TileType {
		if (b.label?.kind === 'promotion') return 'promotion';
		if (b.kind === 'approval' || b.mark.clears === 'person') return 'approval';
		if (b.kind === 'freeze' || b.window?.action === 'Deny') return 'freeze';
		if (b.kind === 'cooldown') return 'cooldown';
		if (b.kind === 'schedule' || b.mark.clears === 'clock') return 'window';
		if (b.kind === 'health') return 'health';
		if (b.kind === 'pin') return 'pin';
		return b.mark.kind === 'unknown' ? 'gate' : 'check';
	}

	/**
	 * ⭐ THE RELEASE LINE, ONE SHORT CLAUSE (owner 2026-11-12: "too much text"). SPEC §7's "every holding tile states its release" stays, in
	 * the fewest words that still name the condition: the env and build that must move first, or the version the provider must reach. The
	 * held builds are named once, on the focus tile; the provider's name once, on its own tile.
	 */
	function linkReleaseLine(l: NeighbourLink): string {
		if (l.side === 'downstream' && focus) {
			if (l.writer === 'contract') return `After ${focus.name} ships ${l.requiredVersion ?? 'a newer version'}`;
			return `After ${envLabel(focus.env)} deploys ${l.held[0] ?? 'its first build'}`;
		}
		if (l.writer === 'contract') {
			const need = l.requiredVersions?.[0] ?? l.requiredVersion;
			return need ? `Needs ${need}` : 'Needs a newer version';
		}
		return l.held[0] ? `After ${envLabel(l.node.env)} deploys ${l.held[0]}` : `After ${envLabel(l.node.env)} deploys first`;
	}

	/** A held gate box's clause: what lets the build through, by kind (`b.mark.clears`, the product's one-per-kind read). */
	function boxReleaseLine(b: GateBox): string {
		if (b.mark.clears === 'pin') return 'Until the pin is cleared';
		if (b.phrase) return b.phrase.charAt(0).toUpperCase() + b.phrase.slice(1);
		return 'Not passing';
	}

	/** The window's state in words, the controller's own `status.active` (never the bar's arithmetic): "Open · closes Fri 18:00 CEST". */
	function windowLine(b: GateBox): string {
		const w = b.window;
		if (!w) return b.phrase.charAt(0).toUpperCase() + b.phrase.slice(1);
		if (w.action === 'Deny') return w.active ? (w.when ? `Frozen · until ${w.when}` : 'Frozen') : w.when ? `Starts ${w.when}` : 'Not in effect';
		return w.active ? (w.when ? `Open · closes ${w.when}` : 'Open') : w.when ? `Closed · opens ${w.when}` : 'Closed';
	}

	/** The bar's tooltip: the rules as written, in the schedule's own zone (a rule is not an instant, so it keeps the spec's zone). */
	function windowRulesTitle(b: GateBox): string {
		const w = b.window;
		if (!w?.rules?.length) return '';
		const verb = w.action === 'Deny' ? 'Frozen' : 'Allowed';
		const rules = w.rules.map((r) => {
			const days = r.daysOfWeek?.length ? r.daysOfWeek.map((d) => d.slice(0, 3)).join(', ') : 'every day';
			const time = r.timeRange ? `${r.timeRange.start ?? '00:00'}–${r.timeRange.end ?? '24:00'}` : 'all day';
			const dates = r.dateRange ? ` (${(r.dateRange.start ?? '').slice(0, 10)} to ${(r.dateRange.end ?? '').slice(0, 10)})` : '';
			return `${days} ${time}${dates}`;
		});
		return `${verb} ${rules.join('; ')} ${w.timezone || 'UTC'}`;
	}

	/** The tile's tooltip: what it holds, and the Kubernetes names behind it (never printed). */
	function boxTitle(b: GateBox): string | undefined {
		const parts = [b.held.length ? `Holding ${b.held.join(', ')}` : '', b.gates.join(', ')].filter(Boolean);
		return parts.length ? parts.join(' · ') : undefined;
	}

	/**
	 * THE WIRES, read off the boxes the grid already placed (geometry in
	 * `hood-wires.ts`). Nothing here positions a box; a wire that is wrong can
	 * only be drawn wrong, never push a label under a neighbour.
	 */
	function measure() {
		if (!root) return;
		/**
		 * ⛔ LOCAL, UNZOOMED CSS PX — NOT RAW CLIENT RECTS. Under CSS `zoom` on an
		 * ancestor (every demo-video capture runs `html { zoom: 1.333 }`)
		 * `getBoundingClientRect` is in ZOOMED px while this SVG draws in the
		 * tree's own px. `currentCSSZoom` is the element's effective zoom; the
		 * `offsetWidth` ratio is the fallback for engines without it.
		 */
		const r = root.getBoundingClientRect();
		const cz = (root as HTMLElement & { currentCSSZoom?: number }).currentCSSZoom;
		const z = cz && cz > 0 ? cz : root.offsetWidth > 0 ? r.width / root.offsetWidth || 1 : 1;
		const local = (el: Element) => {
			const b = el.getBoundingClientRect();
			const left = (b.left - r.left) / z;
			const top = (b.top - r.top) / z;
			const w = b.width / z;
			const h = b.height / z;
			return { left, top, right: left + w, bottom: top + h, width: w, height: h };
		};
		box = { w: root.offsetWidth, h: root.offsetHeight };
		width = root.offsetWidth;
		const focusEl = root.querySelector<HTMLElement>('[data-hood-focus]');
		if (!focusEl) {
			wires = [];
			return;
		}
		/** A box's PORT: the centre of its title row (`data-hood-port`), so a box that grows a second line keeps it. */
		const portOf = (el: Element) => {
			const p = el.querySelector('[data-hood-port]');
			if (!p) return undefined;
			const pr = local(p);
			return pr.top + pr.height / 2;
		};
		const f = { ...local(focusEl), port: portOf(focusEl) };
		const read = (side: 'upstream' | 'downstream'): WireIn[] =>
			[...root!.querySelectorAll<HTMLElement>(`[data-hood-link="${side}"]`)].map((el, i) => ({
				key: el.dataset.key ?? `${side}-${i}`,
				state: (el.dataset.wireState ?? el.dataset.state ?? 'clear') as WireIn['state'],
				rect: local(el),
				port: portOf(el)
			}));
		const up = read('upstream');
		const down = read('downstream');
		downKeys = new Set(down.map((w) => w.key));
		if (width >= COMPACT_AT) {
			wires = compactWires(f, up, down);
		} else {
			wires = narrowWires(f, up, down);
		}
	}

	/** Ends a dashed (unread) wire on a dash, so its head sits on ink. */
	function endOnDash(node: SVGPathElement, dashed: boolean) {
		const apply = (on: boolean) => {
			if (!on) return node.removeAttribute('stroke-dashoffset');
			const len = typeof node.getTotalLength === 'function' ? node.getTotalLength() : 0;
			node.setAttribute('stroke-dashoffset', String(wireDashOffset(len)));
		};
		apply(dashed);
		return { update: apply };
	}

	$effect(() => {
		void hood;
		if (!root) return;
		const ro = new ResizeObserver(() => measure());
		ro.observe(root);
		for (const el of root.querySelectorAll('[data-hood-link],[data-hood-focus]')) ro.observe(el);
		measure();
		return () => ro.disconnect();
	});


</script>

<!--
	⭐ THE GATEHOUSE TILE (2026-11-12, owner: "a bit too much text … the gates and their types could be a lot clearer and have their own
	visuals / styling"; AD round 1: type in the body's shape, no label strip). ROLE: every box on this canvas, one anatomy —
	  1. ONE ROW, 28px tall inside 12px padding (52px tile): the type's own 16px glyph (`gateMark`'s family) leads, the identity in the
	     type's own form follows, the type's own right-hand object (a build for a promotion or dependency, the approver's avatar or
	     Approve for an approval, today's 24h bar for a window), and the 16px state mark ends the row. Every passing tile is this one row.
	  2. only while it holds (or, quiet, while it waits on another stage): one short line under the identity, <= 5 words.
	An approval never grows a second line: Approve, "You can't approve" and the approver's avatar take turns in one slot (coordinator,
	binding: same height pending and approved). Type is glyph + body shape, never a hue: colour stays the state's. Reference: GitHub's
	required-checks list and Vercel's deployment checks (an identity mark per check type, one status mark per row, detail one click away).
-->
{#snippet glyph(type: TileType)}
	{@const T = TYPES[type]}
	<T.icon class="h-4 w-4 shrink-0 text-fg-muted" aria-hidden="true" /><span class="sr-only">{T.word}:</span>
{/snippet}

{#snippet mark(state: MarkState)}
	<span class="inline-flex shrink-0" data-gate-mark={state}><StatusMark {state} /></span>
{/snippet}

<!-- ⭐ SKIP ONCE, THE TILE'S TWO PARTS (bypass-only spec §1, §4). New by design: no existing state means "armed, not fired". Pending: the tile's own held
     line (same slot, same `t-meta`), neutral ink, a 12px glyph; the tile border and mark stay as the controller says (the rule still holds every other
     build). The button is the pin tile's `Clear pin` slot and shape. -->
{#snippet skipPending(sk: Extract<SkipTileState, { kind: 'pending' }>)}
	<span class="inline-flex min-w-0 items-center gap-1.5" data-skip-pending>
		<ForwardStepOutline class="h-3 w-3 shrink-0" aria-hidden="true" />
		<span class="min-w-0 break-words"
			>Skipped once for <span class="t-code-sm">{sk.build}</span
			>{#if sk.waitsFor.length > 0}<span class="text-fg-subtle ml-1">· waits for {sk.waitsFor.join(', ')}</span>{/if}</span
		>
	</span>
{/snippet}

{#snippet skipButton(t: SkipTarget, kind: 'secondary' | 'ghost' = 'secondary')}
	<button type="button" class="btn btn-xs btn-{kind} hit-32 shrink-0 max-sm:min-h-11 max-sm:px-3.5 max-sm:text-sm" data-skip-rule onclick={() => onSkipRule?.(t)}>
		<ForwardStepOutline class="h-4 w-4" aria-hidden="true" />{isCooldownRule(t.rule) ? SKIP_COOLDOWN : 'Skip once'}
	</button>
{/snippet}

<!-- The state word is the row's Details trigger: "Held ⌄" opens the tile's sentence under the row. Neutral ink; the hue stays on the mark. -->
{#snippet gateWord(key: string, word: string, has: boolean)}
	{#if has}
		<button type="button" class="t-meta hit-32 inline-flex shrink-0 items-center gap-0.5 text-fg-muted hover:text-fg max-sm:min-h-11" aria-expanded={!!detailOpen[key]} aria-label="{word}, details" data-gate-word onclick={() => toggleDetail(key)}
			>{word}<ChevronDownOutline class="h-3 w-3 transition-transform {detailOpen[key] ? 'rotate-180' : ''}" aria-hidden="true" /></button>
	{:else}
		<span class="t-meta shrink-0 text-fg-muted" data-gate-word>{word}</span>
	{/if}
{/snippet}

{#snippet linkBox(l: NeighbourLink)}
	{@const theme = themeOf(l.node.env)}
	{@const href = l.node.unresolved ? null : hrefOf(l.node)}
	<!-- A CHAIN PREDECESSOR IS NEVER DRAWN HELD (qa11): `l.chainPredecessor`, never `l.state`, decides. A DOWNSTREAM tile is never drawn held
	     either: it waits on THIS rollout, it does not hold it, so the column's held marks count exactly what holds this build (AD r1 #10). -->
	{@const waiting = l.state === 'blocked' && (l.chainPredecessor || l.side === 'downstream')}
	{@const held = l.state === 'blocked' && !waiting}
	{@const type = linkType(l)}
	{@const sameApp = type === 'promotion' && l.node.name === focus?.name}
	{@const chain = l.chainPredecessor ? chainLine(l) : null}
	{@const line = chain ?? (waiting || held ? [linkReleaseLine(l)] : null)}
	{@const quiet = !held}
	{@const sk = l.side === 'upstream' && l.gate && (held || waiting)
		? (skipState?.([l.gate], type === 'promotion' ? `Promotion from ${l.node.env}` : `${l.node.name} dependency`) ?? null)
		: null}
	{@const offer = sk?.kind === 'offer' && onSkipRule ? sk.target : null}
	<!-- A button cannot nest in an <a>: a tile that carries Skip once is a div, its identity is the `.tap-link` whose overlay still makes the whole tile navigate. -->
	{@const stretch = (!!offer || ((held || waiting) && !!line) || sk?.kind === 'pending') && !!href}
	<svelte:element
		this={href && !stretch ? 'a' : 'div'}
		href={stretch ? undefined : href}
		data-hood-link={l.side}
		use:holdHeight={focus?.id}
		data-state={l.state}
		data-wire-state={waiting ? 'clear' : l.state}
		data-key={l.key}
		data-gate-type={type}
		title={href ? `Open ${l.node.name} in ${l.node.env}${l.node.build ? ` (runs ${l.node.build})` : ''}` : l.node.unresolved ? `${l.node.name} in ${l.node.env} is not in this dashboard` : undefined}
		class="hood-tile gh-tile flex min-w-0 flex-col gap-1 rounded-md border px-3.5 py-[9px] sm:py-3.5 transition-[border-color]
			focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring-color)]
			{held
			? 'border-line bg-surface'
			: l.node.unresolved
				? 'border-dashed border-line-strong bg-subtle'
				: 'border-line bg-surface'}
			{href ? 'hover:border-line-strong' : ''} {stretch ? 'tap-zone' : ''}"
	>
		<span class="gh-row flex min-w-0 items-center gap-2.5 max-sm:flex-wrap max-sm:gap-y-0" data-hood-port>
			{@render glyph(type)}
			<!-- identity in the type's own shape: a promotion IS an environment (the env chip alone: the app is the focus's own name and the
			     build that env runs is one click away); a dependency is the other app and the version it runs (its environment in the tooltip:
			     one chip form on the canvas, the env badge belongs to a promotion). -->
			<svelte:element this={stretch ? 'a' : 'span'} href={stretch ? href : undefined} class="{stretch ? 'tap-link ' : ''}flex min-w-0 flex-1 items-center gap-2">
				{#if !sameApp}<span class="gh-name t-card-title text-fg">{l.node.name}</span>{/if}
				{#if sameApp && theme}
					<Chip role="env" {theme} label={envLabel(l.node.env)} title={l.node.env} class="min-w-0" />
				{:else if sameApp}
					<span class="t-meta min-w-0 truncate text-fg-subtle">{l.node.env}</span>
				{/if}
			</svelte:element>
			{#if sameApp}
				<!-- no right-hand object: the chip is the promotion's drawing -->
			{:else if l.node.build && (held || waiting)}
				<!-- the version it runs, only while it holds (the held line's "Needs ^3.0.0" reads against it); a passing tile is its name and mark (film Gates chapter) -->
				<span class="t-code-sm shrink-0 text-fg-muted tabular-nums" data-gate-version>{l.node.build}</span>
			{:else if l.node.unresolved}
				<span class="t-meta shrink-0 text-fg-subtle" data-gate-version>not visible</span>
			{/if}
			{#if offer}<span class="contents max-sm:order-last max-sm:flex max-sm:basis-full max-sm:items-center max-sm:gap-2.5 max-sm:pl-[26px] max-sm:empty:hidden" data-gate-actions>{@render skipButton(offer)}</span>{/if}
			{#if sk?.kind === 'pending'}
				{@render gateWord(l.key, 'Skipped', true)}
			{:else if held || waiting}
				{@render gateWord(l.key, held ? 'Held' : 'Waiting', !!line)}
			{/if}
			{@render mark(waiting ? 'behind' : l.side === 'downstream' ? 'newest' : l.chainPredecessor ? (chainMark(l) === 'held' ? 'behind' : chainMark(l)) : markState(l.state))}
		</span>
		<!-- the sentence stays in the page, hidden until the state word opens it -->
		{#if sk?.kind === 'pending'}
			<p class="gh-line t-meta min-w-0 text-fg-muted" data-gate-release hidden={!detailOpen[l.key]}>{@render skipPending(sk)}</p>
		{:else if line}
			<p class="gh-line t-meta min-w-0 break-words {quiet ? 'text-fg-muted' : 'text-fg'}" data-gate-release hidden={!detailOpen[l.key]}><CauseText parts={line} /></p>
		{/if}
	</svelte:element>
{/snippet}

{#snippet gateBox(b: GateBox)}
	{@const held = b.state === 'blocked'}
	{@const type = boxType(b)}
	{@const isApproval = type === 'approval'}
	<!-- With no approve permission a held approval says so in its slot, and the tile links to how approvals work. -->
	{@const askRaw = held && isApproval ? approveAsk : null}
	{@const loading = askRaw === ASK_LOADING}
	{@const ask = askRaw && askRaw !== ASK_LOADING ? askRaw : null}
	{@const docsHref = held && isApproval && !ask && !loading && !onSkipRule ? 'https://kuberik.com/docs/gates/approvals/' : null}
	{@const fact = isApproval && !held ? approvedFacts.find((f) => f.who) ?? approvedFacts[0] : undefined}
	<!-- Skip once: schedule / freeze / approval / hand-written gate tiles only (never the pin, never health: not a rule). -->
	{@const sk = held && b.gates.length > 0 && b.kind !== 'pin' && b.kind !== 'health' ? (skipState?.(b.gates, b.title) ?? null) : null}
	{@const offer = sk?.kind === 'offer' && onSkipRule ? sk.target : null}
	<!-- the sentence behind the state word (Details) -->
	{@const detail = !held ? null : isApproval ? (!ask && !loading ? 'Needs approval' : null) : type === 'window' || type === 'freeze' ? windowLine(b) : boxReleaseLine(b)}
	<svelte:element
		this={docsHref ? 'a' : 'div'}
		href={docsHref}
		target={docsHref ? '_blank' : undefined}
		rel={docsHref ? 'noreferrer' : undefined}
		data-hood-link="upstream"
		use:holdHeight={focus?.id}
		data-state={b.state}
		data-key={`gate:${b.key}`}
		data-gate-type={type}
		title={docsHref ? 'How to approve a held build' : type === 'window' || type === 'freeze' ? [windowLine(b), windowRulesTitle(b)].filter(Boolean).join(' · ') : boxTitle(b)}
		class="hood-tile gh-tile flex min-w-0 flex-col gap-1 rounded-md border px-3.5 py-[9px] sm:py-3.5 transition-[border-color]
			border-line bg-surface
			{docsHref ? 'hover:border-line-strong' : ''}"
	>
		<span class="gh-row flex min-w-0 items-center gap-2.5 max-sm:flex-wrap max-sm:gap-y-0" data-hood-port data-approval-row={isApproval ? '' : undefined}>
			{@render glyph(type)}
			<span class="gh-name t-card-title flex-1 text-fg"
				>{#if b.label}<GateLabel label={b.label} glyph={false} href={docsHref ? null : sourceGatesHref(b.label)} />{:else}{b.title}{/if}</span
			>
			<span class="contents max-sm:order-last max-sm:flex max-sm:basis-full max-sm:items-center max-sm:gap-2.5 max-sm:pl-[26px] max-sm:empty:hidden" data-gate-actions>
			{#if isApproval}
				<!-- ⭐ ONE ROW, ONE SLOT, ALWAYS (film Gates chapter 2026-11-29; coordinator, binding: one height pending and approved). Approve,
				     the reserved box while the fleet answers, the empty approver ring ("You can't approve") and the approver's avatar replace
				     each other in place, right before the mark — the film's Release approval tile. -->
				{#if held && ask}
					<span class="shrink-0" in:fade={{ duration: 150 }} data-approve-yours><ApproveButton target={ask} class="btn btn-primary btn-xs" scope /></span>
				{:else if held && loading}
					<span class="inline-block h-7 w-[72px] shrink-0" aria-hidden="true" data-approve-slot></span>
				{:else if held}
					<span class="gh-slot" title="You can't approve this build here" data-approve-none></span>
				{:else if fact?.who}
					<span class="inline-flex shrink-0" title={approvedFacts.map((f) => `${f.build}: ${f.title}`).join('\n')} data-approved-build={fact.build}
						><Avatar name={fact.who} src={actorSrc(fact.who)} size={20} /></span
					>
				{/if}
			{/if}
			<!-- THE ONE ACTION, INLINE: Approve where the viewer can approve (above), Skip once otherwise; Clear pin on the pin tile. -->
			{#if held && b.kind === 'pin' && onClearPin}
				<button type="button" class="btn btn-xs btn-secondary shrink-0" disabled={clearPinDisabled} title={clearPinDisabled ? WANTED_VERSION_OWNED_CLEAR_REASON : undefined} aria-describedby={clearPinDisabled ? 'nb-owned-clear-reason' : undefined} onclick={onClearPin}>{CLEAR_PIN_LABEL}</button>
				{#if clearPinDisabled}<span id="nb-owned-clear-reason" class="sr-only">{WANTED_VERSION_OWNED_CLEAR_REASON}</span>{/if}
			{:else if offer && !(isApproval && ask)}
				{@render skipButton(offer)}
			{/if}
			</span>
			{#if held}
				{@render gateWord(b.key, sk?.kind === 'pending' ? 'Skipped' : 'Held', !docsHref && (!!detail || sk?.kind === 'pending' || (!!offer && isApproval && !!ask)))}
			{/if}
			{@render mark(markState(b.state))}
		</span>
		{#if held}
			{#if sk?.kind === 'pending'}
				<p class="gh-line t-meta min-w-0 text-fg-muted" data-gate-release hidden={!detailOpen[b.key]}>{@render skipPending(sk)}</p>
			{:else if detail}
				<p class="gh-line t-meta min-w-0 break-words text-fg" data-gate-release hidden={!detailOpen[b.key]}>{detail}</p>
			{/if}
			{#if offer && isApproval && ask}
				<div class="gh-line mt-1 self-start" hidden={!detailOpen[b.key]}>{@render skipButton(offer, 'ghost')}</div>
			{/if}
		{/if}
	</svelte:element>
{/snippet}

<!-- ⭐ THE EMPTY-COLUMN PLACEHOLDER (squad-rollout Lane G round 2, item 3):
     one quiet DASHED tile, same shell as every other tile on this canvas
     (`.hood-tile`, `rounded-md p-3`) so an empty column reads as "a column
     with nothing in it" rather than a bare floating word at a different
     scale from its neighbours. `border-dashed border-line-strong`, no
     `data-hood-link` — U-32(c)'s own finding still holds: nothing attaches a
     wire to an empty column, so this costs no wire geometry at any width. -->
{#snippet emptyTile(text: string)}
	<div class="hood-tile hood-tile--empty rounded-md border border-dashed border-line-strong p-3">
		<p class="t-meta text-fg-subtle">{text}</p>
	</div>
{/snippet}

{#snippet upstreamColumn(items: readonly UpItem[])}
	<div class="hood-list grid min-w-0 content-center">
		{#if items.length === 0}
			{@render emptyTile('Nothing gates this rollout')}
		{:else}
			{#each items as item (item.key)}
				{#if item.kind === 'gate'}
					{@render gateBox(item.box)}
				{:else}
					{@render linkBox(item.link)}
				{/if}
			{/each}
		{/if}
	</div>
{/snippet}

{#snippet downstreamColumn(links: readonly NeighbourLink[])}
	<div class="hood-list grid min-w-0 content-center">
		{#if links.length === 0}
			<!-- ⭐ "Nothing waits on this rollout", not "Gates nothing"
			     (squad-rollout Lane G round 5, AD ruling): "gates" as a bare
			     verb here read as a typo at a glance, next to "Gated by" (a
			     different grammatical role) on the other side of the canvas. -->
			{@render emptyTile('Nothing waits on this rollout')}
		{:else}
			{#each links as l (l.key)}
				{@render linkBox(l)}
			{/each}
		{/if}
	</div>
{/snippet}

{#if focus}
	<!-- ⭐ DESIGN LANGUAGE §3.18 (2026-10-09): graph surfaces draw on
	     `.canvas-dots` inside a `rounded-md border-line` frame, the same
	     ground `/dependencies`' own `DependencyNetwork` canvas draws on — so
	     the two graphs read as one object at two scales. This wraps the
	     existing `.hood` grid/SVG unchanged (no class or markup inside it
	     moved) rather than painting the dotted ground onto `.hood` itself,
	     which is also the wire math's own measurement root: the frame only
	     adds a padded backdrop one level out, so `root`'s rect — and every
	     wire computed from it — is exactly as before, just inset by this
	     frame's own padding. -->
	<!-- ⭐ THE CANVAS IS THE PAGE'S ONE HEAVY OBJECT (squad-rollout Lane G
	     round 2, item 3; round 4, item 6, AD ruling revised the numbers).
	     It used to be a graph squeezed into the top third of a 1100px
	     dotted frame with no floor on its own height — most of the card
	     beneath it was empty ground. 280px/32px padding (round 2's own
	     numbers) turned out to be TOO generous once the empty-column fix
	     (above) and the shorter round-4 tiles shrank the graph's own
	     content: a one-row approval hold was 280px tall with ~90px of bare
	     dots above and below it. `min-h-[160px]` + `p-6` (24px) is "content
	     + 24px padding, min 160" — the canvas now fits what it draws instead
	     of a fixed floor taller than most of what it holds. -->
	<div class="canvas-dots min-w-0 rounded-md border border-line p-3 sm:p-6 lg:flex lg:min-h-[160px] lg:items-center lg:p-6">
	<div bind:this={root} class="hood relative w-full" role="group" aria-label="Gates of {focus.name} in {focus.env}">
		<div
			class="hood-grid"
			class:hood-grid--no-up={upstream.length === 0}
			class:hood-grid--no-down={downstream.length === 0}
		>
			<div class="hood-up min-w-0" class:hood-col--empty={upstream.length === 0}>
				<!-- ⭐ COLUMN HEADS AS `t-label` (squad-rollout Lane G round 2, item
				     3): "Gated by · N" / "This rollout" / "Downstream · N" — the label
				     role every other section head on this product uses (28px dot
				     headers, the palette's group heads), not a `t-ui-sm` line that
				     read at body-text weight. -->
				<p class="hood-label t-label text-fg-subtle">
					<span>Gated by · <span class="tabular-nums" data-gated-by-count>{gatedByCount}</span></span>
				</p>
				{@render upstreamColumn(upstream)}
			</div>

			<div class="hood-focus min-w-0">
				<!-- AD r2: the raised focus tile names itself; the column head is for screen readers only (owner: less text). -->
				<p class="sr-only">This rollout</p>
				<!--
					⭐ INTEGRATOR HAND-OFF (a): THE BOX SIZES TO ITS OWN CONTENT NOW.
					It used to carry an inline `min-height` built from
					`focusMinHeight(slot count, pitch)` plus `justify-center`, so a
					short focus (no held build, one line of prose) was stretched to
					fit 5 incoming wire slots — measured ~29px of blank space above
					and below its own content on `checkout-api` staging at 1440. The
					box no longer takes that style at all: it is exactly as tall as
					its three lines. `measure()` reads this element's REAL rect, and
					`slots()` (unowned, unchanged) already anchors to a box's own
					centre and holds its pitch even when the box is shorter than the
					fan needs — which is "anchor the wire slots to it" with zero
					change to the wire geometry itself.
				-->
				<!-- ⭐ THE ONE RAISED OBJECT ON SCREEN, AND THE LARGEST (squad-rollout
				     Lane G round 2 item 3; round 4 item 3, AD ruling). Every other
				     tile on this canvas sits flat on `bg-surface`; the focus is the
				     one thing the reader's eye should land on first: `.surface-raised`
				     (one step lighter + the overlay shadow), `rounded-md` (the SAME
				     8px every gate tile uses — round 4 dropped the 12px `rounded-lg`
				     that made this a third radius on the canvas), glyph-led like
				     every other tile (`StatusMark`, native 16px), name THEN env chip
				     (the gate tiles' own anatomy — this used to lead with the chip).
				     One sans state line ("N builds wait here", not the mono "Held:
				     a, b +1 wait here" that used to wrap an orphan line) with the
				     actual build ids listed below it in `t-code-sm`. -->
				<!-- ⭐ THE FOCUS CARD, THE FILM'S TARGET (film5.js gatesPanel, 2026-11-29): a plain card (the tiles' surface and line, 10px
				     corners, no shadow), the 16px mark beside the name (t-heading), the env chip under the name (desktop; the phone's
				     breadcrumb already names the place), then "runs" and the build in the 20px mono — every line on the name's track.
				     Wires meet it at its vertical centre (no title-row port), the film's fan-in. -->
				<div
					data-hood-focus
					use:holdHeight={focus?.id}
					class="flex min-h-0 gap-2.5 rounded-[10px] border bg-surface p-4 sm:py-[18px]
						border-line"
				>
					<span class="inline-flex h-6 w-4 shrink-0 items-center justify-center">
						<StatusMark state={focusRecovered ? 'failed' : focusHeldBuilds.length > 0 ? 'held' : 'newest'} recovered={focusRecovered} />
					</span>
					<span class="flex min-w-0 flex-1 flex-col items-start">
						<span class="t-heading min-w-0 break-words text-fg">{focus.name}</span>
						{#if themeOf(focus.env)}
							<Chip role="env" theme={themeOf(focus.env)} label={envLabel(focus.env)} title={focus.env} wide class="mt-2 shrink-0 max-sm:hidden" />
						{:else if focus.env}
							<span class="t-meta mt-2 shrink-0 text-fg-subtle max-sm:hidden">{focus.env}</span>
						{/if}
						<p class="t-meta mt-2 text-fg-muted sm:mt-3.5">
							{#if focus.build}runs <span class="t-code ml-1 text-fg">{focus.build}</span
								>{:else}never deployed{/if}
						</p>
						<!-- ⭐ ONE HELD LINE (Gatehouse, 2026-11-12): the builds held here, named once on the canvas. Calm says nothing. -->
						{#if focusHeldBuilds.length > 0}
							<p class="t-meta mt-1 min-w-0 break-words text-fg" data-focus-held title={focusHeldBuilds.join(', ')}>
								{#each shortList(focusHeldBuilds).ids as id, i (i)}{#if i > 0},{' '}{/if}<span class="t-code-sm whitespace-nowrap">{id}</span>{/each}{#if shortList(focusHeldBuilds).more > 0}, {shortList(focusHeldBuilds).more} more{/if} <span class="whitespace-nowrap">held here</span>
							</p>
						{:else if focusWaitsFor}
							<p class="t-meta mt-1 text-fg-subtle">{focusWaitsFor}</p>
						{/if}
					</span>
				</div>
			</div>

			<div class="hood-down min-w-0" class:hood-col--empty={downstream.length === 0}>
				<!-- batch4 #2 follow-up: "Downstream · N", not "Gates · N". These boxes
				     are other rollouts that wait on THIS one; they are not gates of
				     this rollout and are excluded from the "N of M gates holding"
				     count (`gatesOnThisRollout`), so the head must not call them
				     gates. Their held line reads "<build> held downstream": the
				     downstream place's own hold, never this rollout's gate. -->
				<p class="hood-label t-label text-fg-subtle">
					Downstream · <span class="tabular-nums">{hood.downstream.length}</span>
				</p>
				{@render downstreamColumn(downstream)}
			</div>
		</div>

		<svg
			class="pointer-events-none absolute inset-0 overflow-visible"
			width={box.w}
			height={box.h}
			aria-hidden="true"
		>
			<!-- ⭐ THE CONNECTOR (`$lib/graph-wire`): 1 px hairlines in the `wire` token, `held-solid` only for a wire that carries a hold;
			     orthogonal runs with the tiles' 8 px corners from title-row port to title-row port; an open 1 px chevron at the tip.
			     Wires into the focus share one trunk and one tip, so they never cross; held paints last, so on a shared run it is the
			     one you see. One width for every state: a state change recolours a wire, it never moves one. -->
			{#each wires as w (w.key)}
				{@const tone = wireTone(w.state)}
				<!-- film Gates chapter: a rule this build cleared runs in the success line, a holding one in held ink, the rest in the wire
				     ink; no chevron (the fan-in ends on the focus card's edge). -->
				<g class={w.state === 'clear' && !downKeys.has(w.key) ? 'stroke-success-solid' : WIRE_TONE_CLASS[tone]} fill="none" stroke-width={WIRE_STROKE}
					stroke-linecap={w.state === 'unknown' ? 'butt' : 'round'} stroke-linejoin="round"
					data-wire={w.key} data-wire-tone={w.state === 'clear' && !downKeys.has(w.key) ? 'passed' : tone}>
					<path
						d={w.d}
						stroke-dasharray={w.state === 'unknown' ? `${WIRE_DASH.on} ${WIRE_DASH.off}` : undefined}
						use:endOnDash={w.state === 'unknown'}
						data-tip="{w.tip[0]},{w.tip[1]}"
					/>
				</g>
			{/each}
		</svg>
	</div>
	</div>
{/if}

<style>
	/*
	 * ⭐ THE FILM'S GATES FRAME (film5.js gatesPanel, 2026-11-29). Two shapes:
	 *  - NARROW (< 560px of its own width, the phone): every layer full width, stacked — the "Gated by" tiles 8px apart, a short centre
	 *    trunk down to the focus card, the downstream column (if any) under it, indented past its spine.
	 *  - FROM 560px: two columns, the film's proportions — "Gated by" tiles up to 480px, a gutter up to 140px the wires turn in at its
	 *    middle, the focus card up to 420px centred against the tile stack, the downstream column UNDER the focus. Left-aligned like the
	 *    film (the dots fill what is left on the right), so the group never drifts at 1920.
	 */
	.hood {
		container-type: inline-size;
	}
	.hood-grid {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		row-gap: 16px;
	}
	.hood-label {
		margin-bottom: 8px;
	}
	.hood-list {
		gap: 8px;
	}
	.hood-down {
		padding-left: 28px;
	}
	/* An empty column is not drawn at any width (nothing attaches a wire to it). */
	.hood-grid--no-up .hood-up,
	.hood-grid--no-down .hood-down {
		display: none;
	}
	@container (min-width: 560px) {
		.hood-grid {
			--hood-gutter: clamp(4rem, 12cqi, 140px);
			grid-template-columns: minmax(0, 480px) var(--hood-gutter) minmax(0, 420px);
			grid-template-rows: 1fr auto auto 1fr;
			row-gap: 0;
			justify-content: start;
		}
		.hood-list {
			gap: 12px;
		}
		.hood-up {
			grid-column: 1;
			grid-row: 1 / -1;
		}
		.hood-focus {
			grid-column: 3;
			grid-row: 2;
		}
		.hood-down {
			grid-column: 3;
			grid-row: 3;
			margin-top: 16px;
		}
		.hood-grid--no-up {
			grid-template-columns: minmax(0, 420px);
		}
		.hood-grid--no-up .hood-focus,
		.hood-grid--no-up .hood-down {
			grid-column: 1;
		}
	}
	.hood-tile {
		min-width: 0;
	}

	/* ⭐ GATEHOUSE TILE PARTS (2026-11-12, AD round 2; film Gates chapter 2026-11-29). One 28px row (it hosts a 28px Approve without
	   growing), so a passing tile is 14 + 28 + 14 = 56px whatever its type (9 + 28 + 9 = 46 on a phone, the film's two heights); a held
	   line sits under the identity, aligned past the 16px glyph and its 10px gap. */
	.gh-row {
		min-height: 28px;
	}
	/* A gate's name never shrinks below its longest word (no mid-word breaks at the narrow three-column widths, 800-1100px of
	   container); the name wraps between words when it must. */
	.gh-name {
		min-width: auto;
		overflow-wrap: normal;
	}
	.gh-line {
		padding-left: 26px;
	}
	/* The approver's slot while nobody this viewer can be has approved: a 20px dashed ring, the size of the Avatar that fills it. */
	.gh-slot {
		display: inline-block;
		flex-shrink: 0;
		width: 20px;
		height: 20px;
		border-radius: 9999px;
		border: 1px dashed var(--k-line-strong);
	}
</style>
