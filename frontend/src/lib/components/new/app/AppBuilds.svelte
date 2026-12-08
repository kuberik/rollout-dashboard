<script lang="ts">
	import { buildTone } from './ledger-word';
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
	 * ?opt=film (Luka 2026-12-04, "weird how the build is expanded … the whole builds card is then weirdly animated"): NO in-card disclosure.
	 * A build row opens BuildPopover (floats, the card never changes height) or, with `&build=b`, links to its change page. The default
	 * page keeps the disclosure below.
	 */
	import Card from '$lib/components/Card.svelte';
	import ChangeIdentity from '../identity/ChangeIdentity.svelte';
	import { CodeOutline, ChevronDownOutline, ChevronRightOutline, PlaySolid, MapPinAltOutline } from 'flowbite-svelte-icons';
	import { noReleasesAt, buildIdentity, rangeOfBuild, type PlaceHold, type TRow, type HomeState } from '../data';
	import { changePath } from '$lib/pr-ref';
	import BuildPopover, { type FoldedBuild, type BuildCommit, type PrRef } from './BuildPopover.svelte';
	import { hueInk } from '$lib/view-models/state-tone';
	import { failedPartsOfHrefs } from '../change/detail-model';
	import { foldLedger, stopWord, stopShort, placeNote, ledgerWait, type Stop } from './app-model';
	import PlaceRow from './PlaceRow.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import { toneSolid } from '$lib/view-models/state-tone';

	export type PlaceView = { row: TRow; pinned: boolean; approve: TRow['action']; slipAction: TRow['action']; toggle: (() => void) | null; open: boolean };
	let { film = false, buildOpen = 'a', stops, places, view, rollup: roll = '', noReleases = '', fromHistory = false, phone = false, nested = false, hs = 'incident', onDeploy }: { stops: Stop[]; places: PlaceHold[]; /** how each place is drawn (row, pin, the action it owns, its pipeline toggle) */ view: (p: PlaceHold) => PlaceView; rollup?: string; /** the state word when the app has no releases (no source, or an empty catalogue): no "newest", "custom" or lag words */ noReleases?: string; /** the builds listed come from deploy history, not from a catalogue */ fromHistory?: boolean; phone?: boolean; nested?: boolean; hs?: HomeState; onDeploy: (place: PlaceHold, build: string) => void; /** ?opt=film: neutral rollup words (FILM-BAR §5a), one-line place rows */ film?: boolean; /** ?opt=film&build=a|b (Luka 2026-12-04, no in-card accordion): how a build row opens its details. `a` (default): the BuildPopover floats beside the row, the card never changes height. `b`: a build with a PR is a link to its change page (/changes/<repo>/pull/<n>, as the Changes pages link it); a build without a PR keeps the popover (there is no change page to go to, and its Deploy must stay one tap away) */ buildOpen?: 'a' | 'b' } = $props();

	let openStops = $state(new Set<string>());
	let openFolds = $state(new Set<string>());
	const flipIn = (s: Set<string>, k: string) => { const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k); return n; };
	const items = $derived(foldLedger(stops, openFolds));
	/** a build id longer than the 102px id column (a release version such as `v1.4.0-rc.2.main.20261207.ab12cd3`, not a 7-char sha):
	 *  the titles move under the ids (the phone layout) instead of being drawn over them */
	const longIds = $derived(stops.some((s) => s.build.length > 12));
	/* no release = not affected: a place whose Rollout has no releases says "No releases yet" and is not counted */
	const counted = $derived(places.filter((p) => !noReleasesAt(p.href)));
	const total = $derived(counted.length);
	const onNewest = $derived(stops[0] && !stops[0].custom ? stops[0].places.filter((p) => !noReleasesAt(p.href)).length : 0);
	/* overview-film: a place waits for its upstream only once the build it waits for runs somewhere (app-model ledgerWait) */
	const occupied = $derived(new Set(stops.filter((s) => s.places.length).map((s) => s.build)));
	/* a failed place whose checks have all recovered reads `failed`; `failing` is a check failing now */
	/** ?opt=film AD r3 B2: a build's mark is the film's state dot (film5 buildsPanel BMARK: the 'dot' of the state its places are in): the worst
	 *  state among the places that run it, in the state's own solid (state-tone.ts), 6px. A build no place runs keeps the hollow ring. */
	const stopTone = (st: Stop): string | null => (!film || !st.places.length ? null : toneSolid(buildTone(st.places.map((p) => view(p)))));
	/* ?opt=film (no in-card accordion): ONE build's popover is open at a time; its anchor is the build row */
	let popKey = $state<string | null>(null);
	const anchors: Record<string, HTMLElement | undefined> = $state({});
	/** the build's change page when it has a PR: the identity /changes prints (data.ts buildIdentity), routed the way row-changes.ts links it */
	const changeHrefOf = (s: Stop): string | null => {
		if (!film || !s.pr) return null;
		for (const p of places) {
			const idn = buildIdentity(s.build, p.href);
			const owner = idn?.href ? /github\.com\/([^/]+)\//.exec(idn.href)?.[1] ?? null : null;
			if (idn?.pr && owner) return changePath(owner, idn.repo, { number: idn.pr });
		}
		return null;
	};
	const changeHrefs = $derived(new Map(film ? stops.map((s) => [s.key, changeHrefOf(s)] as const) : []));
	/** the commits in a build (the History tab's range, data.ts rangeOfBuild): read at a place that runs it, else at any place of the app */
	const commitsOf = (s: Stop): BuildCommit[] => {
		for (const p of [...s.places, ...places]) {
			const r = rangeOfBuild(p.href, s.build);
			if (r?.commits?.length) return r.commits;
		}
		return [];
	};
	/** the build's PR as `owner/repo#n`, to read its checks */
	const prRefOf = (s: Stop): PrRef | null => {
		if (!film || !s.pr) return null;
		for (const p of places) {
			const idn = buildIdentity(s.build, p.href);
			const owner = idn?.href ? /github\.com\/([^/]+)\//.exec(idn.href)?.[1] ?? null : null;
			if (idn?.pr && owner) return { owner, repo: idn.repo, number: idn.pr };
		}
		return null;
	};
	const foldedOf = (stops: Stop[]): FoldedBuild[] => stops.map((s) => ({ build: s.build, title: s.title, pr: s.pr, author: s.author ?? null, age: s.ageLabel.replace(/^built /, ''), href: changeHrefs.get(s.key) ?? null }));
	const failedWords = $derived(failedPartsOfHrefs(places.filter((p) => p.state === 'failed').map((p) => p.href)));
</script>

<Card icon={CodeOutline} title="Builds" padded={false} class="min-w-0">
	{#snippet rollup()}{#if film}<!-- ?opt=film r5: one fact, no dot list; r6: the phone's words at every width ("1 of 7 on the newest", text budget ≤70 words) (its separator is a 20px padding pulled back by a -20px margin: off the 4/6/8/12/16/24 scale in every census) --><span class="t-ui-sm whitespace-nowrap tabular-nums text-fg-subtle" data-builds-rollup>{noReleases ? noReleases : roll || `${onNewest} of ${total} on the newest`}</span>{:else}<!-- the shared dot list: facts joined by a neutral dot that never starts or ends a line --><div class="dot-list t-ui-sm min-w-0 tabular-nums text-fg-subtle"><div class="dot-list-row flex flex-wrap items-center gap-y-0.5" data-builds-rollup>{#each (film ? [] : failedWords) as w (w)}{#if w.endsWith(' failing')}<span class="inline-flex items-center gap-2 whitespace-nowrap font-medium {film ? 'text-fg-muted' : hueInk('danger')}" data-failing-part><span class="h-1.5 w-1.5 rounded-full bg-danger-solid" aria-hidden="true"></span>{w}</span>{:else}<span class="whitespace-nowrap">{w}</span>{/if}{/each}<span class="whitespace-nowrap">{noReleases ? noReleases : roll || (phone ? `${onNewest} of ${total} on the newest` : `${onNewest} of ${total} ${total === 1 ? 'place' : 'places'} on the newest build`)}</span></div></div>{/if}{/snippet}
	{#if stops.length}
		{#if fromHistory}<p class="t-meta border-line-subtle border-b px-4 py-2 text-fg-subtle" data-from-history>Builds from deploy history</p>{/if}
		<ul class="ledger relative" class:film class:long-ids={longIds} data-ledger>
			{#each items as it (it.kind === 'fold' ? `fold:${it.key}` : it.stop.key)}
				{#if it.kind === 'fold'}
					<li class="fold">{#if film}<button type="button" class="fold-row t-meta tap-zone w-full text-left" aria-haspopup="dialog" aria-expanded={popKey === `fold:${it.key}`} aria-controls="build-pop-fold-{it.key}" bind:this={anchors[`fold:${it.key}`]} onclick={() => (popKey = popKey === `fold:${it.key}` ? null : `fold:${it.key}`)}><span class="fold-dash" aria-hidden="true"></span><span class="min-w-0 truncate text-fg-subtle">{it.stops.length} builds not running anywhere</span><span class="t-code-sm text-fg-disabled max-sm:hidden">{it.stops[0].build} – {it.stops[it.stops.length - 1].build}</span><span class="fold-slot" aria-hidden="true"></span></button><BuildPopover open={popKey === `fold:${it.key}`} onclose={() => { if (popKey === `fold:${it.key}`) popKey = null; }} anchor={anchors[`fold:${it.key}`]} id="build-pop-fold-{it.key}" build="" title={null} pr={null} author={null} age="" lag="" folded={foldedOf(it.stops)} />{:else}<button type="button" class="fold-row t-meta tap-zone w-full text-left" onclick={() => (openFolds = flipIn(openFolds, it.key))} aria-expanded="false"><span class="fold-dash" aria-hidden="true"></span><span class="min-w-0 truncate text-fg-subtle">{it.stops.length} builds not running anywhere</span><span class="t-code-sm text-fg-disabled max-sm:hidden">{it.stops[0].build} – {it.stops[it.stops.length - 1].build}</span><span class="fold-slot" aria-hidden="true"></span></button>{/if}</li>
				{:else}
					{@const s = it.stop}
					{@const open = openStops.has(s.key)}
					{@const isNew = !noReleases && !s.custom && s.index === 0 && !s.places.length}
					{@const settled = s.places.length > 0 && s.places.every((p) => view(p).row.group === 'rest')}
					<li class="stop-li" class:occ={s.places.length > 0 || s.index === 0} data-truth-kind="build" data-truth-build={s.build} data-truth-author={s.author ?? ''} data-truth-title={s.title ?? ''} data-truth-lag={noReleases ? '' : s.custom ? 'custom' : String(s.index)} data-truth-deploy={s.deployTo.map((p) => p.place).join(',')}>
						{#if film}
							{@const href = buildOpen === 'b' ? changeHrefs.get(s.key) ?? null : null}
							{@const label = `${s.build}${noReleases ? '' : `, ${stopWord(s)}`}${s.title ? `, ${s.pr ? `#${s.pr} ` : ''}${s.title}` : ''}`}
							{#if href}
								<!-- ?opt=film&build=b: the build row IS the way to its change page (one tab stop, a link that reads as a row; the chevron points out) -->
								<a {href} class="stop tap-zone" class:empty={!s.places.length} class:newest={isNew} class:custom={s.custom} aria-label="{label}, open its change" bind:this={anchors[s.key]} data-build-link>
									<span class="dot" style:background={stopTone(s)} aria-hidden="true" data-build-tone={film && s.places.length ? '' : undefined}></span>
									<span class="s-main"><span class="t-code s-id" title={s.build}>{#each s.build.split(/(?<=[.\-+_])/) as part, pi (pi)}{#if pi}<wbr />{/if}{part}{/each}</span>{#if s.custom}<span class="s-lag t-meta">{stopShort(s)}</span>{/if}{#if isNew}<span class="s-new"><Chip role="newest" label="new" class="shrink-0" /></span>{/if}</span>
									{#if s.title && !(film && settled)}<span class="s-ttl t-body"><ChangeIdentity layout="inline" title={s.title} ref={s.pr != null ? { label: `#${s.pr}`, href: null, kind: 'pr' } : s.sha ? { label: s.sha.slice(0, 7), href: null, kind: 'sha' } : null} author={s.author} class="min-w-0" />{#if isNew}<Chip role="newest" label="new" class="shrink-0" />{/if}</span>{/if}
									<ChevronRightOutline class="s-cv h-4 w-4" aria-hidden="true" />
								</a>
							{:else}
								<!-- ?opt=film: the row opens the BuildPopover; nothing in the card moves (the popover floats, the chevron does not turn) -->
								<button type="button" class="stop tap-zone" class:empty={!s.places.length} class:newest={isNew} class:custom={s.custom} aria-haspopup="dialog" aria-expanded={popKey === s.key} aria-controls="build-pop-{s.key}" aria-label={label} bind:this={anchors[s.key]} onclick={() => (popKey = popKey === s.key ? null : s.key)}>
									<span class="dot" style:background={stopTone(s)} aria-hidden="true" data-build-tone={film && s.places.length ? '' : undefined}></span>
									<span class="s-main"><span class="t-code s-id" title={s.build}>{#each s.build.split(/(?<=[.\-+_])/) as part, pi (pi)}{#if pi}<wbr />{/if}{part}{/each}</span>{#if s.custom}<span class="s-lag t-meta">{stopShort(s)}</span>{/if}{#if isNew}<span class="s-new"><Chip role="newest" label="new" class="shrink-0" /></span>{/if}</span>
									{#if s.title && !(film && settled)}<span class="s-ttl t-body"><ChangeIdentity layout="inline" title={s.title} ref={s.pr != null ? { label: `#${s.pr}`, href: null, kind: 'pr' } : s.sha ? { label: s.sha.slice(0, 7), href: null, kind: 'sha' } : null} author={s.author} class="min-w-0" />{#if isNew}<Chip role="newest" label="new" class="shrink-0" />{/if}</span>{/if}
									<ChevronDownOutline class="s-cv h-4 w-4" aria-hidden="true" />
								</button>
								<BuildPopover open={popKey === s.key} onclose={() => { if (popKey === s.key) popKey = null; }} anchor={anchors[s.key]} id="build-pop-{s.key}" build={s.build} title={s.title} pr={s.pr} author={s.author} age={s.ageLabel} lag={noReleases ? '' : stopWord(s)} commits={popKey === s.key ? commitsOf(s) : []} prRef={popKey === s.key ? prRefOf(s) : null} deploy={s.deployTo[0] ? { place: s.deployTo[0].place, run: () => onDeploy(s.deployTo[0], s.build) } : null} changeHref={changeHrefs.get(s.key) ?? null} titleOnRow={!!s.title && !settled && (s.places.length > 0 || isNew)} />
							{/if}
						{:else}
							<button type="button" class="stop tap-zone" class:empty={!s.places.length} class:newest={isNew} class:ok={settled && !film} class:custom={s.custom} aria-expanded={open} aria-label="{s.build}{noReleases ? '' : `, ${stopWord(s)}`}{s.title ? `, ${s.title}` : ''}" onclick={() => (openStops = flipIn(openStops, s.key))}>
								<span class="dot" style:background={stopTone(s)} aria-hidden="true" data-build-tone={film && s.places.length ? '' : undefined}></span>
								<span class="s-main"><span class="t-code s-id" title={s.build}>{#each s.build.split(/(?<=[.\-+_])/) as part, pi (pi)}{#if pi}<wbr />{/if}{part}{/each}</span>{#if s.custom}<span class="s-lag t-meta">{stopShort(s)}</span>{/if}{#if isNew}<span class="s-new"><Chip role="newest" label="new" class="shrink-0" /></span>{/if}</span>
								{#if s.title && !(film && settled)}<span class="s-ttl t-body"><ChangeIdentity layout="inline" title={s.title} ref={s.pr != null ? { label: `#${s.pr}`, href: null, kind: 'pr' } : s.sha ? { label: s.sha.slice(0, 7), href: null, kind: 'sha' } : null} author={s.author} class="min-w-0" />{#if isNew}<Chip role="newest" label="new" class="shrink-0" />{/if}</span>{/if}
								<ChevronDownOutline class="s-cv h-4 w-4 transition-transform {open ? 'rotate-180' : ''}" aria-hidden="true" />
							</button>
							{#if open}
								<div class="disc">
									<span class="t-meta inline-flex flex-wrap items-center gap-x-2 text-fg-subtle tabular-nums" data-stop-facts>{s.ageLabel}{#if !noReleases && !s.custom && s.index}{' · '}{stopWord(s).toLowerCase()}{/if}</span>
									{#if !s.title && !s.author}<span class="t-meta text-fg-subtle">No details recorded for this build</span>{/if}<!-- the #PR and the author are the row's meta line (each fact once) -->
									{#each s.deployTo.slice(0, 1) as p (p.href)}<button type="button" class="btn btn-secondary btn-xs gap-2 max-sm:min-h-11 max-sm:px-3.5 max-sm:text-sm" aria-label="Deploy {s.build} to {p.place}" onclick={() => onDeploy(p, s.build)}><PlaySolid class="h-3.5 w-3.5" aria-hidden="true" />Deploy</button>{/each}
								</div>
							{/if}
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
	.s-id { color: var(--k-fg); font-weight: 500; min-width: 0; overflow-wrap: anywhere; }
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
		/* long build ids (longIds): a 102px id column would draw the title over the id. The build takes line 1 whole (never cut, it
		   breaks only after its . - + _ joints) with its NEW chip right after it; the title and its #PR · author wrap on line 2, in
		   full, at the build's x; the places line up at that x too. */
		.ledger.long-ids .stop { grid-template-columns: 16px minmax(0, 1fr) 16px; padding-block: 8px; row-gap: 2px; }
		.ledger.long-ids.film .stop { grid-template-columns: 16px minmax(0, 1fr) 28px; }
		.ledger.long-ids .s-main { display: flex; grid-column: 2; grid-row: 1; column-gap: 8px; }
		.ledger.long-ids .s-id { margin-left: 0; }
		.ledger.long-ids .stop:has(.s-ttl) .s-new { display: flex; }
		.ledger.long-ids .s-ttl { grid-column: 2; grid-row: 2; color: var(--k-fg-muted); }
		.ledger.long-ids .s-ttl > :global(:not(:first-child)) { display: none; }
		.ledger.long-ids .s-ttl :global(.cid) { flex-wrap: wrap; row-gap: 2px; }
		.ledger.long-ids .s-ttl :global(.cid-title) { white-space: normal; overflow: visible; text-overflow: clip; font-weight: 400; color: var(--k-fg-muted); }
		.ledger.long-ids .stop :global(.s-cv) { grid-column: 3; }
		.ledger.long-ids .disc { padding-left: 40px; }
	}
	@container (min-width: 640px) {
		.ledger.film .stop :global(.s-cv) { opacity: 0; }
		.ledger.film .stop:hover :global(.s-cv), .ledger.film .stop:focus-visible :global(.s-cv), .ledger.film .stop[aria-expanded='true'] :global(.s-cv) { opacity: 1; }
	}
</style>
