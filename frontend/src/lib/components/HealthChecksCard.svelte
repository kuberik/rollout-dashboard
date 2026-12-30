<svelte:options runes={true} />

<script lang="ts">
	import { HeartOutline } from 'flowbite-svelte-icons';
	import { untrack } from 'svelte';
	import type { HealthCheck } from '../../types';
	import CheckStateMark from './CheckStateMark.svelte';
	import PipeMark from './PipeMark.svelte';
	import BakeMeter from './BakeMeter.svelte';
	import { formatShortDuration } from '$lib/view-models/stage-advance';
	import { checkBake, failureWord, type BakeRollout } from '$lib/view-models/bake-checks';
	import { hueInk, type ToneHue } from '$lib/view-models/state-tone';
	import Card from './Card.svelte';
	import UnavailableCard from './UnavailableCard.svelte';
	import FailureSourceRow from './FailureSourceRow.svelte';
	import RecoveredStrip from './RecoveredStrip.svelte';
	import { checkView, clock, type CheckVerdict, type SnapCheck } from '$lib/view-models/health-failures';
	import { formatAgoCompact, formatTimeAgoCompact } from '$lib/utils';
	import { now } from '$lib/stores/time';
	import {
		recoveredLabel,
		readsHealthy,
		recoveredTitle,
		pendingRowText,
		HEALTH_CHECKS_UNAVAILABLE
	} from '$lib/view-models/health-witness';

	/**
	 * ⭐ `windowStart` IS THE FIX FOR "4/4 healthy AND NOTHING ELSE".
	 *
	 * A critic recovered a failing check to `Healthy` leaving `lastErrorTime` in
	 * place — the witness semantics this system deliberately relies on, which
	 * rollout and stepgate read to catch transient failures they would otherwise
	 * miss. The API returned `{"status":"Healthy","lastErrorTime":"…01:39:09Z",
	 * "message":"p99 latency back within SLO"}` while the other three checks had
	 * no `lastErrorTime` at all. This card rendered **`Health Checks — 4/4
	 * healthy`** and stopped, because with no failing and no pending rows the
	 * body below never rendered: **no list, and no expander to open.** There was
	 * no affordance anywhere in the product to learn a check had been erroring
	 * ninety seconds earlier, so the operator concluded the alert that paged
	 * them was noise.
	 *
	 * `null` (the default) means the caller has no deploy to anchor the window
	 * to, and every check then reads as plain `passing` — the pre-2026-08-31
	 * behaviour, and the honest one: an error with no attempt to be evidence
	 * about is not a witness. See `view-models/health-witness.ts` for why the
	 * window is `max(deployedAt, lastRetryAt)` and not a fixed age.
	 */
	let {
		healthChecks,
		windowStart = null,
		emptyState = false,
		loadError = false,
		onRetry = null,
		isRetrying = false,
		failedChecks: snapshot = [],
		bakeStart = null,
		bake = null
	}: {
		healthChecks: HealthCheck[];
		windowStart?: Date | null;
		/** Draw a one-line "no health checks" card instead of nothing (Overview). */
		emptyState?: boolean;
		/** The load failed: the list is UNKNOWN, never "no checks". Wins over `healthChecks`. */
		loadError?: boolean;
		onRetry?: (() => void) | null;
		isRetrying?: boolean;
		/** history[0].failedHealthChecks: the snapshot whose observations a recovered check draws (the figure that failed, never the live healthy value) */
		failedChecks?: SnapCheck[];
		/** history[0].bakeStartTime: the recovered strip's axis starts here (falls back to `windowStart`) */
		bakeStart?: string | null;
		/** the Rollout whose attempt this is: each check is judged by the bake rule (`checkBake`), so a check that is baking draws its own progress, a failed one why */
		bake?: BakeRollout | null;
	} = $props();
	const classifyCheck = (hc: HealthCheck, w: Date | null): CheckVerdict => checkView(hc, w, snapshot).verdict;
	type CheckState = CheckVerdict;
	let showAll = $state<Set<string>>(new Set());
	const SOURCE_FOLD = 3;
	const axisStart = $derived(bakeStart ? new Date(bakeStart) : windowStart);

	let expandedMessages = $state<Set<string>>(new Set());

	function toggleMessage(key: string) {
		const next = new Set(expandedMessages);
		if (next.has(key)) {
			next.delete(key);
		} else {
			next.add(key);
		}
		expandedMessages = next;
	}

	// ⛔ FOUR STATES NOW, AND THE FOUR SETS ARE DISJOINT. `recovered` used to sit
	// inside `healthyChecks`, which is exactly why it was invisible: counted as
	// part of `4/4 healthy`, then drawn as one more green chip in a row that
	// only renders when something else is already wrong.
	const failedChecks = $derived(
		healthChecks.filter((hc) => classifyCheck(hc, windowStart) === 'failing')
	);
	const pendingChecks = $derived(
		healthChecks.filter((hc) => classifyCheck(hc, windowStart) === 'pending')
	);
	const recovered = $derived(
		healthChecks.filter((hc) => classifyCheck(hc, windowStart) === 'recovered')
	);
	const healthyChecks = $derived(
		healthChecks.filter((hc) => classifyCheck(hc, windowStart) === 'passing')
	);
	/* state-only colour: only the failing part is in danger ink; pending, recovered and passing read in the neutral meta ink (the all-healthy sentence stays success). Same parts, same order as before. */
	const rollupParts = $derived(
		(
			[
				failedChecks.length > 0 ? { text: `${failedChecks.length} failing`, ink: 'text-fg' } : null,
				pendingChecks.length > 0 ? { text: `${pendingChecks.length} pending`, ink: 'text-fg-muted' } : null,
				recovered.length > 0 ? { text: `${recovered.length} recovered`, ink: 'text-fg-muted' } : null,
				healthyChecks.length > 0
					? failedChecks.length + pendingChecks.length + recovered.length === 0
						? { text: `${healthChecks.length} healthy`, ink: 'text-fg-muted' }
						: { text: `${healthyChecks.length} healthy`, ink: 'text-fg-muted' }
					: null
			] as ({ text: string; ink: string } | null)[]
		).filter((x): x is { text: string; ink: string } => x !== null)
	);
	function errorAgo(hc: HealthCheck): string {
		return hc.status?.lastErrorTime ? formatAgoCompact(hc.status.lastErrorTime, $now) : 'earlier';
	}

	/**
	 * ⭐ ROW POSITION IS DECIDED ONCE, NEVER RE-DERIVED FROM CURRENT STATE.
	 * (2026-09-21, film critic finding: a pending check's row lived in the
	 * `pendingChecks` `{#each}` block, near the top; the instant it passed it
	 * reclassified into `healthyChecks`, a SEPARATE `{#each}` block at the
	 * bottom — Svelte has no idea those are "the same row", so it unmounted
	 * one element and mounted another, and on screen the row jumped to the
	 * bottom and swapped places with whatever had been below it, in the same
	 * frame the badge turned green.)
	 *
	 * `order` is the render sequence — a list of stable keys, computed once
	 * per NEW key (see the `$effect` below), never re-sorted after. A key's
	 * classification (`classifyCheck`, computed fresh per render from live
	 * data) still decides everything about how the row LOOKS — icon, tint,
	 * badge, message — just not WHERE it sits. "Pending sorts first" survives
	 * only as the rule for a key's INITIAL position, exactly as asked: once
	 * placed, a row holds its slot through every future status change.
	 */
	function checkKey(hc: HealthCheck): string {
		return `${hc.metadata?.name ?? ''}/${hc.metadata?.namespace ?? ''}`;
	}

	function priorityOf(state: CheckState): number {
		return state === 'failing' ? 0 : state === 'pending' ? 1 : state === 'recovered' ? 2 : 3;
	}

	function initialOrder(list: HealthCheck[], window: Date | null): string[] {
		return list
			.map((hc, i) => ({ key: checkKey(hc), i, p: priorityOf(classifyCheck(hc, window)) }))
			.sort((a, b) => a.p - b.p || a.i - b.i)
			.map((x) => x.key);
	}

	// Computed once, at component creation, from whatever `healthChecks` the
	// card first mounted with — NOT inside `$effect`/`$derived`, which would
	// re-run (and, without care, re-sort) on every later prop update. A plain
	// top-level statement in a Svelte component's `<script>` runs exactly
	// once per instance, which is exactly "decided when the card mounts".
	// `untrack` says so explicitly — without it, Svelte's compiler (correctly
	// suspicious of a `$state` initializer that reads a `$props()` value)
	// warns `state_referenced_locally`, assuming the more common bug of
	// meaning `$derived` here. This one really does mean "read once".
	let order = $state<string[]>(untrack(() => initialOrder(healthChecks, windowStart)));

	// The only thing allowed to grow `order` after mount: a check the card has
	// never seen before (a new HealthCheck object appearing on a later poll).
	// It is appended, sorted only among ITSELF and any other newcomers in the
	// same batch — every key already in `order` keeps its slot untouched.
	$effect(() => {
		const seen = new Set(order);
		const newcomers = healthChecks
			.filter((hc) => !seen.has(checkKey(hc)))
			.map((hc) => ({ key: checkKey(hc), p: priorityOf(classifyCheck(hc, windowStart)) }))
			.sort((a, b) => a.p - b.p)
			.map((x) => x.key);
		if (newcomers.length > 0) {
			order = [...order, ...newcomers];
		}
	});

	const byKey = $derived(new Map(healthChecks.map((hc) => [checkKey(hc), hc])));

	/**
	 * ⭐ THIS CARD NOW USES `Card`, NOT A HAND-ROLLED HEADER. (defect #4,
	 * design re-check) `COMPOSITION-GRAMMAR.md`'s own numbers: every header
	 * on the reference page measures 47px because `Card` floors it there;
	 * this component's own `px-4 py-3` bar with no `min-h` measured 45px —
	 * two numbers for what is meant to be one idiom. `Card`'s `icon` prop
	 * takes the same conditional glyph this header always chose; the rollup
	 * is a snippet because the four states here (failing/pending/recovered/
	 * healthy) need four different inks that `Card`'s four `VerdictTone`
	 * values don't all cover (no `warning` tone exists — amber is reserved
	 * for `stuck`, see `Card.svelte`'s own note on why) — this rollup is the
	 * one legitimate case for `warning` yellow at header scale, unchanged
	 * from before the migration.
	 */
	/* AD r1-7 (exp/overview-film): the header icon is neutral, as on every signed tab; the state lives in the rollup and the rows */

	/** the row's one state word (film: "Healthy", "Pending") and its ink; healthy is the success word, the only hue a calm row spends */
	/** the film's small filled marks (PipeMark): a pending check is the still amber clock, never a spinner on load */
	const MARK = { failing: 'failed', pending: 'checking', passing: 'done' } as const;
	const WORD: Record<CheckVerdict, string> = { failing: 'Failing', pending: 'Pending', recovered: 'Recovered', passing: 'Healthy' };
	/* the ink comes from the one table (state-tone.ts `hueInk`): only the hue is named here */
	const WORD_HUE: Record<CheckVerdict, ToneHue | null> = { failing: 'danger', pending: 'progress', recovered: null, passing: 'success' };
	const wordInk = (v: CheckVerdict) => hueInk(WORD_HUE[v]);
	/** what KIND of check it is (the film's middle column): the HealthCheck's `spec.class`, named */
	const KIND: Record<string, string> = {
		kustomization: 'Kustomization',
		helmrelease: 'Helm release',
		kstatus: 'Kubernetes resources',
		'prometheus-alert': 'Prometheus alert',
		'datadog-monitor-crd': 'Datadog monitor',
		'datadog-incidents': 'Datadog incidents'
	};
	function kindOf(hc: HealthCheck): string {
		const c = (hc.spec as { class?: string } | undefined)?.class ?? '';
		return KIND[c] ?? (c ? c.replace(/[-_]/g, ' ').replace(/^./, (x) => x.toUpperCase()) : 'Check');
	}
	function displayName(hc: HealthCheck): string {
		return (
			hc.metadata?.annotations?.['kuberik.com/display-name'] || hc.metadata?.name || 'health check'
		);
	}
</script>

{#if loadError}
	<!-- UNKNOWN is not NONE: the same fact the change-version dialog states when
	     it cannot load the checks. Retry is the same control `PartialDataNotice` draws. -->
	<UnavailableCard
		icon={HeartOutline}
		title="Health checks"
		sentence={HEALTH_CHECKS_UNAVAILABLE.sentence}
		{onRetry}
		{isRetrying}
	/>
{:else if healthChecks.length > 0}
	<Card
		icon={HeartOutline}
		title="Health checks"
		padded={false}
		dataTour="health-checks"
	>
		{#snippet rollup()}
			<!-- never print a zero count; each part in its own ink (Group.svelte's rollup draws its counts the same way) -->
			<span class="t-ui-sm">{#each rollupParts as part, i (part.text)}{#if i > 0}<span class="text-fg-muted">{' \u00b7 '}</span>{/if}<span class={part.ink}>{part.text}</span>{/each}</span>
		{/snippet}
		<!--
			⭐ ONE ROW, ONE POSITION, FOUR LOOKS. (2026-09-21, film critic finding
			2.) This used to be four separate `{#each}` blocks, one per
			classification, so a check changing classification (pending →
			passing) moved from one block to another and visibly swapped places
			with its neighbour in the same frame its badge turned green. Now
			there is exactly one `{#each}`, over `order` (decided once at mount —
			see that `$state`'s own note above), and the classification
			(`classifyCheck`, current data, every render) only ever changes how
			THIS row looks, never where it sits. The row's own element persists
			across a status change (same key, same position in `order`).

			⛔ S-10 — NO COLOUR TWEEN ON A STATE CHANGE. (2026-10-08.) This used
			to carry `transition-colors duration-300` on the row background and
			on `stateChip`'s ink, so the WORD (instant, text content has no
			tween) and the TONE (gliding over 300ms) disagreed for the length
			of the glide — frame 3 of the retry showcase reads `PASSING` in
			amber ink on an amber row. A state change is a FACT, not a
			gradient: the word, the chip's tone and the row's tint now flip in
			the same frame, every time. (Hover/focus affordances elsewhere in
			the product keep their own transitions — this rule is specifically
			about a STATE value, not about interaction feedback.)
		-->
		<!--
			exp/overview-film: the hero film's check list. One list directly in the card (no inner box; hairlines between rows); each row is one line on a shared grid
			(mark, name, kind, state word right in its ink), 48px like the pipeline's steps. The age and the provider's pending message
			left the row (glanceable: the word is the state); a failing row still hangs its evidence under itself, never truncated.
			One row, one position, four looks (decided once at mount, see `order`); a state change flips word, ink and tint in one frame.
		-->
		<div class="hc-cq">
		<ul class="hc-list" data-hc-list>
		{#each order as key (key)}
			{@const hc = byKey.get(key)}
			{#if hc}
				{@const v = checkView(hc, windowStart, snapshot)}
				{@const state = v.verdict}
				{@const failing = state === 'failing'}
				{@const recoveredRow = state === 'recovered'}
				{@const hasRows = v.rows.length > 0}
				{@const brow = bake ? checkBake(bake, hc, $now) : null}
				{@const hold = brow && brow.phase === 'Waiting' && brow.started ? brow.startLeftMs : null}
				<li data-testid="hc-row" data-hc-state={state} class="hc-row" class:hc-row--failing={failing}>
					<div class="hc-line" title={state === 'pending' ? pendingRowText(hc, $now) : (v.message ?? undefined)}>
						{#if state === 'recovered'}<CheckStateMark verdict={state} />{:else}<PipeMark state={MARK[state]} />{/if}
						<span class="t-body min-w-0 text-fg [overflow-wrap:anywhere]" data-hc-name>{displayName(hc)}</span>
						<span class="t-meta min-w-0 text-fg-muted" data-hc-kind>{kindOf(hc)}</span>
						{#if brow?.notApplicable}
							<!-- a label selector that selects no object: nothing to bake, nothing to fail -->
							<span data-testid="hc-sub" class="t-meta justify-self-end whitespace-nowrap text-fg-muted">Nothing to check</span>
						{:else}
							<span data-testid="hc-sub" class="t-meta justify-self-end whitespace-nowrap {wordInk(state)}">{WORD[state]}</span>
						{/if}
					</div>
					{#if brow && (brow.phase === 'Baking' || brow.phase === 'Failed' || (brow.phase === 'Waiting' && brow.started))}
						<!-- the check's own bake: counted time against its length while it bakes (a Pending check keeps counting), the reason in words when it failed the bake -->
						<div class="pb-3 pl-11 pr-4" data-testid="hc-bake" data-bake-phase={brow.phase}>
							{#if (brow.phase === 'Baking' || brow.phase === 'Waiting') && brow.totalMs > 0}
								<BakeMeter elapsedMs={brow.elapsedMs} totalMs={brow.totalMs} note={hold !== null ? (hold > 0 ? `Fails in ${formatShortDuration(hold)} if still unhealthy` : 'Past its timeout') : undefined} />
							{:else if brow.phase === 'Failed'}
								<span class="t-meta text-fg">Bake failed{' \u00b7 '}{failureWord(brow.failure)}</span>
							{/if}
						</div>
					{/if}
					{#if failing && !hasRows && v.message}
						<p class="t-meta text-fg-muted pb-3 pl-11 pr-4 break-words">{v.message}</p>
					{/if}
					{#if hasRows || (recoveredRow && v.recovery)}
					<div class="flex flex-col pb-3 pl-11 pr-4">
						{#if hasRows}
							{@const folded = !showAll.has(key) && v.rows.length > SOURCE_FOLD}
							<ul class="flex flex-col gap-3">
								{#each folded ? v.rows.slice(0, SOURCE_FOLD) : v.rows as r (r.key)}<FailureSourceRow row={r} />{/each}
							</ul>
							{#if folded}
								<button type="button" class="btn btn-secondary btn-xs mt-2 self-start" onclick={() => (showAll = new Set(showAll).add(key))}>Show {v.rows.length - SOURCE_FOLD} more</button>
							{/if}
						{/if}
						{#if recoveredRow && v.recovery}
							<RecoveredStrip recovery={v.recovery} {axisStart} />
							{#if v.recovery.rows.length > 0}
								<ul class="mt-2 flex flex-col gap-3">
									{#each v.recovery.rows as r (r.key)}<FailureSourceRow row={r} />{/each}
								</ul>
							{/if}
						{/if}
					</div>
					{/if}
				</li>
			{/if}
		{/each}
		</ul>
		</div>
	</Card>
{:else if emptyState}
	<!-- An honest empty state instead of nothing (AD round 4: the deploying
	     Overview's rail was a lone card over empty space). -->
	<Card icon={HeartOutline} title="Health checks" verdict="none" padded={false}>
		<p class="t-meta text-fg-subtle px-4 py-3">
			No health checks select this rollout, so a deploy counts as done when its steps finish.
		</p>
	</Card>
{/if}

<style>
	.hc-cq {
		container-type: inline-size;
	}
	/* AD r2-N3: a narrow card (a phone) keeps every check on one line: the kind column steps out, the word stays */
	@container (max-width: 380px) {
		.hc-line {
			grid-template-columns: 16px minmax(0, 1fr) auto;
		}
		.hc-line :global([data-hc-kind]) {
			display: none;
		}
	}
	/* round 5 (Luka: "weirdly wrapped in another box"): the rows sit directly in the card, hairlines between them, as Resources and Recent events do */
	.hc-list {
		margin: 0;
	}
	.hc-row + .hc-row {
		border-top: 1px solid var(--k-line);
	}
	.hc-row--failing {
		background-color: color-mix(in oklab, var(--k-danger-tint) 45%, transparent);
	}
	/* mark | name | kind | word: the name and kind columns line up down the list */
	.hc-line {
		display: grid;
		grid-template-columns: 16px minmax(0, 1.15fr) minmax(0, 1fr) auto;
		align-items: center;
		column-gap: 12px;
		min-height: 48px;
		padding: 8px 16px;
	}
</style>
