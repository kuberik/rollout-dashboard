<script lang="ts">
	/**
	 * r34 builds-lag (B) — THE SOUNDING LEDGER: the one card of /apps/<name> that says which build each place runs and how far behind it is.
	 * ROLE (owner, on a phone: "it should be way more clear how behind each environment is. I think it could be incorporated into builds"):
	 * the app's own build sequence, newest first, as the History tab's spine (a stop per build: mono id · commit title · lag · age); every
	 * place stands once, under the build it runs, with its health mark + one state word. How far behind a place is = how many stops sit
	 * above it, counted in THIS app's builds only (app-model ledgerOf, pinned to each place's own tab "Newer builds" count); a build no
	 * place runs is a dim stop (the gap = the lag made visible); runs of >= 4 such stops fold into one grey row; a build outside the
	 * sequence is "Custom build", labelled and never counted.
	 * WHY PLACES MERGED INTO BUILDS: Places and Builds each printed the build, its age and the currency of the same places, so "how far behind"
	 * was said in two cards and visible in neither; one object (a place on a build) cannot honestly sit in two lists. Merged, the lag is
	 * geometry: the distance between the lead stop and the stop a place stands on.
	 * WHY NO EXISTING COMPONENT FITS: the Overview's Newer builds (hand-rolled in a 4,000-line route) lists one place's candidates; BuildRow is
	 * the Revisions ledger row (no places, no Deploy); RolloutRow lists rollouts, not builds. This borrows the History spine (16px mark
	 * column on a 1px line-strong spine) and proportions (44/56px rows) and the Newer-builds disclosure (title, author, PR, Deploy).
	 * Phone (owner §5): a stop = id · lag word · age (one line); a place = mark · chip · state word (one line, wraps if long);
	 * commit title, author, PR and Deploy are one tap on the stop. Time in state is a 1440-only column.
	 * Lineage: shared/builds-mock/mock-A.html "Sounding" (picked), the tab's Newer builds.
	 */
	import Card from '$lib/components/Card.svelte';
	import Avatar from '$lib/components/Avatar.svelte';
	import { CodeOutline, ChevronDownOutline, PlaySolid, MapPinAltOutline } from 'flowbite-svelte-icons';
	import { avatarSrc, noReleasesAt, type PlaceHold, type TRow, type HomeState } from '../data';
	import { hueInk } from '$lib/view-models/state-tone';
	import { failedPartsOfHrefs } from '../change/detail-model';
	import { foldLedger, stopWord, stopShort, placeNote, ledgerWait, type Stop } from './app-model';
	import PlaceRow from './PlaceRow.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import { toneSolid, type ToneState } from '$lib/view-models/state-tone';
	import { markOf, markRecoveredOf } from '../rollout-view';

	export type PlaceView = { row: TRow; pinned: boolean; approve: TRow['action']; slipAction: TRow['action']; toggle: (() => void) | null; open: boolean };
	let { film = false, stops, places, view, rollup: roll = '', noReleases = '', fromHistory = false, phone = false, nested = false, hs = 'incident', onDeploy }: { stops: Stop[]; places: PlaceHold[]; /** how each place is drawn (row, pin, the action it owns, its pipeline toggle) */ view: (p: PlaceHold) => PlaceView; rollup?: string; /** the state word when the app has no releases (no source, or an empty catalogue): no "newest", "custom" or lag words */ noReleases?: string; /** the builds listed come from deploy history, not from a catalogue */ fromHistory?: boolean; phone?: boolean; nested?: boolean; hs?: HomeState; onDeploy: (place: PlaceHold, build: string) => void; /** ?opt=film: neutral rollup words (FILM-BAR §5a), one-line place rows */ film?: boolean } = $props();

	let openStops = $state(new Set<string>());
	let openFolds = $state(new Set<string>());
	const flipIn = (s: Set<string>, k: string) => { const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k); return n; };
	const items = $derived(foldLedger(stops, openFolds));
	/* no release = not affected: a place whose Rollout has no releases says "No releases yet" and is not counted */
	const counted = $derived(places.filter((p) => !noReleasesAt(p.href)));
	const total = $derived(counted.length);
	const onNewest = $derived(stops[0] && !stops[0].custom ? stops[0].places.filter((p) => !noReleasesAt(p.href)).length : 0);
	/* overview-film: a place waits for its upstream only once the build it waits for runs somewhere (app-model ledgerWait) */
	const occupied = $derived(new Set(stops.filter((s) => s.places.length).map((s) => s.build)));
	/* a failed place whose checks have all recovered reads `failed`; `failing` is a check failing now */
	/** ?opt=film AD r3 B2: a build's mark is the film's state dot (film5 buildsPanel BMARK: the 'dot' of the state its places are in): the worst
	 *  state among the places that run it, in the state's own solid (state-tone.ts), 6px. A build no place runs keeps the hollow ring. */
	const WORST: ToneState[] = ['failed', 'recovered', 'approval-yours', 'approval', 'held', 'checking', 'deploying', 'done'];
	const stopTone = (st: Stop): string | null => {
		if (!film || !st.places.length) return null;
		let best: ToneState = 'done';
		for (const p of st.places) {
			const v = view(p), r = v.row, m = markOf(r);
			const t: ToneState = v.pinned ? 'held' : r.group === 'rest' ? 'done' : m === 'failed' ? (markRecoveredOf(r) ? 'recovered' : 'failed') : m === 'approval' ? (r.needsYou ? 'approval-yours' : 'approval') : m;
			if (WORST.indexOf(t) < WORST.indexOf(best)) best = t;
		}
		return toneSolid(best);
	};
	const failedWords = $derived(failedPartsOfHrefs(places.filter((p) => p.state === 'failed').map((p) => p.href)));
</script>

<Card icon={CodeOutline} title="Builds" padded={false} class="min-w-0">
	{#snippet rollup()}{#if film}<!-- ?opt=film r5: one fact, no dot list (its separator is a 20px padding pulled back by a -20px margin: off the 4/6/8/12/16/24 scale in every census) --><span class="t-ui-sm whitespace-nowrap tabular-nums text-fg-subtle" data-builds-rollup>{noReleases ? noReleases : roll || (phone ? `${onNewest} of ${total} on the newest` : `${onNewest} of ${total} ${total === 1 ? 'place' : 'places'} on the newest build`)}</span>{:else}<!-- the shared dot list: facts joined by a neutral dot that never starts or ends a line --><div class="dot-list t-ui-sm min-w-0 tabular-nums text-fg-subtle"><div class="dot-list-row flex flex-wrap items-center gap-y-0.5" data-builds-rollup>{#each (film ? [] : failedWords) as w (w)}{#if w.endsWith(' failing')}<span class="inline-flex items-center gap-2 whitespace-nowrap font-medium {film ? 'text-fg-muted' : hueInk('danger')}" data-failing-part><span class="h-1.5 w-1.5 rounded-full bg-danger-solid" aria-hidden="true"></span>{w}</span>{:else}<span class="whitespace-nowrap">{w}</span>{/if}{/each}<span class="whitespace-nowrap">{noReleases ? noReleases : roll || (phone ? `${onNewest} of ${total} on the newest` : `${onNewest} of ${total} ${total === 1 ? 'place' : 'places'} on the newest build`)}</span></div></div>{/if}{/snippet}
	{#if stops.length}
		{#if fromHistory}<p class="t-meta border-line-subtle border-b px-4 py-2 text-fg-subtle" data-from-history>Builds from deploy history</p>{/if}
		<ul class="ledger relative" class:film data-ledger>
			{#each items as it (it.kind === 'fold' ? `fold:${it.key}` : it.stop.key)}
				{#if it.kind === 'fold'}
					<li class="fold"><button type="button" class="fold-row t-meta tap-zone w-full text-left" onclick={() => (openFolds = flipIn(openFolds, it.key))} aria-expanded="false"><span class="fold-dash" aria-hidden="true"></span><span class="min-w-0 truncate text-fg-subtle">{it.stops.length} builds not running anywhere</span><span class="t-code-sm text-fg-disabled max-sm:hidden">{it.stops[0].build} – {it.stops[it.stops.length - 1].build}</span><span class="fold-slot" aria-hidden="true"></span></button></li>
				{:else}
					{@const s = it.stop}
					{@const open = openStops.has(s.key)}
					{@const isNew = !noReleases && !s.custom && s.index === 0 && !s.places.length}
					{@const settled = s.places.length > 0 && s.places.every((p) => view(p).row.group === 'rest')}
					<li class="stop-li" class:occ={s.places.length > 0 || s.index === 0} data-truth-kind="build" data-truth-build={s.build} data-truth-author={s.author ?? ''} data-truth-title={s.title ?? ''} data-truth-lag={noReleases ? '' : s.custom ? 'custom' : String(s.index)} data-truth-deploy={s.deployTo.map((p) => p.place).join(',')}>
						<button type="button" class="stop tap-zone" class:empty={!s.places.length} class:newest={isNew} class:ok={settled && !film} class:custom={s.custom} aria-expanded={open} aria-label="{s.build}{noReleases ? '' : `, ${stopWord(s)}`}{s.title ? `, ${s.title}` : ''}" onclick={() => (openStops = flipIn(openStops, s.key))}>
							<span class="dot" style:background={stopTone(s)} aria-hidden="true" data-build-tone={film && s.places.length ? '' : undefined}></span>
							<span class="s-main"><span class="t-code s-id">{s.build}</span>{#if s.custom}<span class="s-lag t-meta">{stopShort(s)}</span>{/if}{#if isNew}<span class="s-new"><Chip role="newest" label="new" class="shrink-0" /></span>{/if}</span>
							{#if s.title && !(film && settled)}<span class="s-ttl t-body"><span class="min-w-0" title={s.title}>{#if s.pr}#{s.pr}{' '}{/if}{s.title}</span>{#if isNew}<Chip role="newest" label="new" class="shrink-0" />{/if}</span>{/if}
							<ChevronDownOutline class="s-cv h-4 w-4 transition-transform {open ? 'rotate-180' : ''}" aria-hidden="true" />
						</button>
						{#if open}
							<div class="disc">
								{#if s.title}<span class="t-body text-fg">{#if film && s.pr}#{s.pr}{' '}{/if}{s.title}</span>{/if}
								<span class="t-meta inline-flex flex-wrap items-center gap-x-2 text-fg-subtle tabular-nums" data-stop-facts>{s.ageLabel}{#if !noReleases && !s.custom && s.index}{' · '}{stopWord(s).toLowerCase()}{/if}</span>
								<span class="t-meta inline-flex flex-wrap items-center gap-x-2 text-fg-muted">{#if s.author}<Avatar name={s.author} src={avatarSrc(s.author)} size={16} />{s.author}{/if}{#if s.pr && !film}<span class="t-code-sm text-fg-subtle">#{s.pr}</span>{/if}{#if !s.title && !s.author}<span class="text-fg-subtle">No details recorded for this build</span>{/if}</span>
								{#each s.deployTo.slice(0, 1) as p (p.href)}<button type="button" class="btn btn-secondary btn-xs gap-2 max-sm:min-h-11 max-sm:px-3.5 max-sm:text-sm" aria-label="Deploy {s.build} to {p.place}" onclick={() => onDeploy(p, s.build)}><PlaySolid class="h-3.5 w-3.5" aria-hidden="true" />Deploy</button>{/each}
							</div>
						{/if}
					</li>
					{#each s.places as p (p.href)}{@const v = view(p)}<PlaceRow row={v.row} place={p} pinned={v.pinned} note={film || noReleasesAt(p.href) ? null : placeNote(s, p)} noReleases={noReleasesAt(p.href)?.label ?? null} wait={ledgerWait(p, places, occupied)} approve={v.approve} open={v.open} {nested} toggle={v.toggle} {hs} slipAction={v.slipAction} {film} />{/each}
				{/if}
			{/each}
		</ul>
	{:else}
		<div class="flex flex-col items-center gap-1 px-4 py-6 text-center">
			<MapPinAltOutline class="h-5 w-5 text-fg-disabled" aria-hidden="true" />
			<p class="t-ui text-fg">No place runs this app yet</p>
			<p class="t-meta text-fg-subtle">Builds appear once a rollout deploys it.</p>
		</div>
	{/if}
</Card>

<style>
	/* overview-film (builds lane, 2026-11-29): the ledger as the landing film draws it (film5 buildsPanel). A build row is mark · id · #PR title
	   · NEW; a place row is mark · chip · state word. No spine, no lag or age column on the row (both moved into the stop's disclosure, and
	   the strip above says each environment's lag), no resting chevron (it shows on hover and focus). Rows 44 / 32 (phone 40 / 30). */
	.ledger { padding-block: 6px 8px; }
	.stop-li { position: relative; }
	.stop { display: grid; grid-template-columns: 16px minmax(0, 1fr) 16px; column-gap: 8px; align-items: center; width: 100%; min-height: 40px; padding: 4px 16px 4px 10px; text-align: left; position: relative; }
	.stop:hover { background: var(--k-hover, transparent); }
	/* marks: small and filled; the newest build no place runs yet is a small open ring (the film's "wait") */
	.dot { width: 6px; height: 6px; border-radius: 999px; justify-self: center; background: var(--k-fg); }
	.stop.ok .dot { background: var(--k-success-solid, var(--k-fg)); }
	.stop.empty .dot { width: 8px; height: 8px; background: transparent; box-shadow: inset 0 0 0 1.5px var(--k-line-strong); }
	.stop.newest .dot { box-shadow: inset 0 0 0 1.5px var(--k-fg-subtle); }
	.stop.custom .dot { width: 8px; height: 8px; background: transparent; box-shadow: inset 0 0 0 1.5px var(--k-fg-muted); }
	.stop.empty:not(.newest) { min-height: 32px; }
	.s-main { grid-column: 2; grid-row: 1; display: flex; align-items: center; column-gap: 10px; min-width: 0; }
	.s-id { color: var(--k-fg); font-weight: 500; }
	.stop.empty:not(.newest) .s-id { color: var(--k-fg-subtle); }
	.s-lag { color: var(--k-fg-subtle); white-space: nowrap; }
	/* phone (ship lane "apps", 2026-11-30: a title is never hidden): the title wraps on a second line under the id, at the id's left edge;
	   its NEW chip stays on the id line */
	.s-ttl { display: block; grid-column: 2; grid-row: 2; min-width: 0; color: var(--k-fg-muted); overflow-wrap: anywhere; padding-bottom: 4px; }
	@container (max-width: 559.98px) { .s-ttl > :global(:not(:first-child)) { display: none; } }
	.stop.empty:not(.newest) .s-ttl { color: var(--k-fg-subtle); }
	.stop :global(.s-cv) { grid-column: 3; grid-row: 1; color: var(--k-fg-subtle); opacity: 0; transition: opacity 120ms; }
	.stop:hover :global(.s-cv), .stop:focus-visible :global(.s-cv), .stop[aria-expanded='true'] :global(.s-cv) { opacity: 1; }
	.disc { display: grid; gap: 4px; justify-items: start; padding: 0 16px 8px 34px; }
	.fold-slot { display: none; }
	.fold-row { display: grid; grid-template-columns: 16px minmax(0, 1fr) auto; column-gap: 8px; align-items: center; min-height: 32px; padding: 0 16px 0 10px; background: var(--k-subtle); }
	.fold-dash { width: 8px; height: 1px; justify-self: center; background: var(--k-fg-disabled); }
	@container (min-width: 560px) {
		/* id at x 44, title at x 150 (the film's columns) */
		.stop { grid-template-columns: 16px 102px minmax(0, 1fr) 16px; min-height: 44px; padding-left: 16px; }
		.stop.empty:not(.newest) { min-height: 36px; }
		.s-main { display: contents; }
		.s-id { grid-column: 2; grid-row: 1; margin-left: 4px; }
		.s-lag { grid-column: 3; grid-row: 1; }
		.s-ttl { display: flex; align-items: center; gap: 10px; grid-column: 3; grid-row: 1; min-width: 0; color: var(--k-fg); overflow-wrap: anywhere; padding-bottom: 0; }
		.stop:has(.s-ttl) .s-new { display: none; }
		.s-new { grid-column: 3; grid-row: 1; display: flex; }
		.stop :global(.s-cv) { grid-column: 4; }
		.disc { padding-left: 170px; }
		.fold-row { padding-left: 16px; }
	}
	/* ?opt=film round 3 (builds layout): one right edge. Every row (build, place, fold) ends in one 28px slot at the card's right padding (16px);
	   the place state word is right-aligned 8px before it (PlaceRow). Phone: every row one line, 44px; the #PR title is the disclosure's first
	   line. The dim build (no place runs it) is id only, 32px at >= 560. Spacing on the 4/6/8/12/16/24 scale. */
	.ledger.film .stop { grid-template-columns: 16px minmax(0, 1fr) 28px; padding: 0 16px 0 12px; min-height: 44px; }
	.ledger.film .s-main { column-gap: 8px; }
	.ledger.film .s-ttl { display: none; }
	.ledger.film .stop :global(.s-cv) { grid-column: 3; justify-self: end; opacity: 1; } /* phone: the chevron's right edge is the place words' right edge (x = card - 16) */
	.ledger.film .fold-row { grid-template-columns: 16px minmax(0, 1fr) auto 28px; min-height: 44px; padding: 0 16px 0 12px; }
	.ledger.film .fold-slot { display: block; grid-column: 4; }
	.ledger.film .disc { padding-left: 36px; }
	@container (min-width: 560px) {
		.ledger.film .stop { grid-template-columns: 16px 102px minmax(0, 1fr) 28px; padding: 0 16px; }
		.ledger.film .stop.empty:not(.newest) { min-height: 32px; }
		.ledger.film .stop.empty:not(.newest) .s-ttl { display: none; }
		.ledger.film .stop:not(.empty:not(.newest)) .s-ttl { display: flex; gap: 8px; }
		.ledger.film .stop :global(.s-cv) { grid-column: 4; }
		.ledger.film .fold-row { min-height: 32px; padding: 0 16px; }
		.ledger.film .disc { padding-left: 170px; }
	}
	@container (min-width: 640px) {
		.ledger.film .stop :global(.s-cv) { opacity: 0; }
		.ledger.film .stop:hover :global(.s-cv), .ledger.film .stop:focus-visible :global(.s-cv), .ledger.film .stop[aria-expanded='true'] :global(.s-cv) { opacity: 1; }
	}
</style>
