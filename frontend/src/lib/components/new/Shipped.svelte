<svelte:options runes={true} />

<script lang="ts">
	/**
	 * SHIPPED: the change ledger page body (deploy-history r1, c-redesign). ROLE: answer "what shipped, how far did it get, and is change #N in prod"
	 * from the RECORDED deploy store, in three places with ONE row: /changes/shipped (everyone), the incident cut (`?before=`: prod, newest first, rows
	 * say "18m before") and the app page's History tab (`app` set: this app's changes, no app column). Activity stays the per-deploy log.
	 * REFERENCES: Card + 47px header + rollup (Shipped), QueryBar + QuickFilters (the Changes list's own filter row, chips without counts: the
	 * card's stats line says each count once), SegmentedControl (range), ChangeRow in a `change-rows` list (ShippedRow), ActivityDayHeader's
	 * proportions for the day strips inside ONE list card (a-tweak's "Landed in prod"), `.btn-secondary` fold. NEW BY DESIGN: the bar chart's
	 * left edge where recording began (r2: a 1px dashed mark and one caption; the axis starts there and a range that would only reach further
	 * back is off, so the missing span is never painted), and the reach track in the row's mark slot. The chart always draws 24 to 90 bars and a day shows 6 rows then folds, so nothing grows with the fleet; older days
	 * load by time cursor ("Older: Nov 30 - Dec 7"). On a phone the chart folds to its stats line, so the list starts above the fold.
	 */
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { ChartOutline, ClockOutline, FlagOutline, ChevronDownOutline, CloseOutline, RectangleListOutline } from 'flowbite-svelte-icons';
	import Card from '$lib/components/Card.svelte';
	import SegmentedControl from '$lib/components/SegmentedControl.svelte';
	import QueryBar from '$lib/components/filter/QueryBar.svelte';
	import QuickFilters from '$lib/components/filter/QuickFilters.svelte';
	import { parseQuery, queryParams, matches, type FacetDef, type FilterQuery } from '$lib/components/filter/filter-model';
	import ShippedRow from './ShippedRow.svelte';
	import { NOW, githubAbsence, type HomeState } from './data';
	import ConnectGithubAction from '$lib/components/ConnectGithubAction.svelte';
	import { recordedFromFleet } from './shipped-fleet';
	import {
		select, summary, busiest, buckets, plotFrac, dayGroups, pageOf, span, dateWord, clock, parseCut, cutValue, readCut, afterCut,
		RANGES, RANGE_LABEL, readDayCut, rangeOff, barCut, straddlesStart, chainOf, DAY_CAP, FOLD_MIN, INCIDENT_HOURS, HOUR, DAY, windowStart, weekGroups, quiet, rangeForCut, rangeRank, unrecordedCut, binWord, type ShipEnv, type Range, type ShipRow, type Query, type DayGroup
	} from './shipped-ledger';

	let { state: hs, app = null }: { state: HomeState; app?: string | null } = $props();
	const now = NOW.getTime();
	/* phone: the chart folds behind its stats line until asked for */
	let chartOpen = $state(false);

	/* the store: derived from the fleet's own records and deploy histories (shipped-fleet.ts), the same ones In flight, Landed and the app's
	   Overview read, so no page tells a second story */
	const fleetRec = $derived(recordedFromFleet(hs, now));
	/* the ledger is drawn from the GitHub changes: until they answer the page draws skeletons (never "Nothing shipped yet"), and when GitHub is
	   the reason there are none, the empty state says so (the sentence In flight uses) */
	const ab = $derived(githubAbsence());
	const loading = $derived(ab?.kind === 'loading');
	/* an app's History starts where THAT app's own history does; the team ledger starts at the earliest app and says once that some keep less */
	const rec = $derived(app && fleetRec.appSince?.[app] !== undefined ? { ...fleetRec, since: fleetRec.appSince[app], partial: false } : fleetRec);
	const LESS = 'Some apps keep less history';

	let pages = $state(0);
	let extra = $state(0);
	/* a cut carries its window (R7-DES-2): a click on a bar sets it to the bar's own span (?hours=24 for a day); a typed cut keeps the default 6 hours */
	const hoursAsked = $derived(Number(page.url.searchParams.get('hours')));
	const baseHours = $derived(Number.isInteger(hoursAsked) && hoursAsked >= 1 && hoursAsked <= 24 * 14 ? hoursAsked : INCIDENT_HOURS);
	const incidentHours = $derived(baseHours + INCIDENT_HOURS * extra);

	/* ---- URL is the state: ?range ?before ?qk (quick) ?repo ?author ?reached ?app ?q ---- */
	const cut = $derived(parseCut(page.url.searchParams.get('before')));
	const asked = $derived<Range | null>((RANGES as readonly string[]).includes(page.url.searchParams.get('range') ?? '') ? (page.url.searchParams.get('range') as Range) : null);
	/* with a cut the chart is the smallest range that holds the cut and the hours the list names, never a chart of today for a cut on Dec 5 (R5-DES-1) */
	const needed = $derived<Range | null>(cut !== null ? rangeForCut(cut, incidentHours, rec) : null);
	const range = $derived<Range>(needed ? (asked && rangeRank(asked) > rangeRank(needed) ? asked : needed) : (asked ?? '30d'));
	/* the env a change must reach to count: prod, or the last env of an app that has no prod (R6-UX-1); the team ledger counts prod */
	const end = $derived<ShipEnv>(app ? ((rec.chains?.[app] ?? []).slice(-1)[0] ?? 'prod') : 'prod');
	const quick = $derived((['prod', 'notprod', 'rolledback', 'mine'] as const).find((k) => k === page.url.searchParams.get('qk')) ?? null);
	const defs: FacetDef<ShipRow>[] = $derived([
		{ key: 'repo', label: 'Repo', of: (r) => r.repo },
		...(app ? [] : [{ key: 'app', label: 'App', of: (r: ShipRow) => r.apps[0] }]),
		{ key: 'author', label: 'Author', of: (r) => (r.you ? 'me' : (r.author ?? 'automatic')), word: (v) => (v === 'me' ? 'Me' : v) },
		{ key: 'reached', label: 'Reached', of: (r) => r.far, values: ['dev', 'test', 'staging', 'prod'].filter((e) => rec.rows.some((r) => r.far === e)) }
	]);
	const text = (r: ShipRow) => [r.title, r.repo, r.pr ? `#${r.pr}` : (r.sha ?? ''), ...r.apps, r.author ?? ''];
	const fq = $derived(parseQuery(page.url.searchParams, [...defs]));

	function nav(mut: (u: URL) => void) {
		const u = new URL(page.url); mut(u);
		goto(u.pathname + u.search + u.hash, { replaceState: true, keepFocus: true, noScroll: true });
	}
	const setRange = (r: Range) => { pages = 0; nav((u) => { u.searchParams.set('range', r); }); };
	const setQuery = (q: FilterQuery) => { pages = 0; nav((u) => { const p = queryParams(u.searchParams, q, [...defs]); u.search = p.toString(); }); };
	const setQuick = (id: string) => { pages = 0; nav((u) => { if (quick === id) u.searchParams.delete('qk'); else u.searchParams.set('qk', id); }); };
	const setCut = (v: string | null, hours: number | null = null) => { pages = 0; extra = 0; nav((u) => { if (v) u.searchParams.set('before', v); else u.searchParams.delete('before'); if (v && hours && hours !== INCIDENT_HOURS) u.searchParams.set('hours', String(hours)); else u.searchParams.delete('hours'); }); };

	/* ---- selection ---- */
	const base = $derived<Query>({ range, app, end, events: !!app, before: cut, quick: quick && quick !== 'mine' ? quick : null, mine: quick === 'mine' });
	const ranged = $derived(select(rec, { ...base, quick: null, mine: false }));
	const inRange = $derived(ranged.filter((r) => matches(r, fq, defs, text)));
	const picked = $derived(new Set(select(rec, base)));
	const rows = $derived(inRange.filter((r) => picked.has(r)));
	/* the chart is the whole range (the cut's hours are its shaded window); every filter (search, chips, Mine) scopes it, the stats and Most changes the same way (R5-UX-5) */
	const wide = $derived(select(rec, { ...base, before: null }).filter((r) => matches(r, fq, defs, text)));
	/* the chips carry no counts: the card's stats line says each count once (R1-DES-1) */
	const quicks = $derived([
		...(app ? [] : [{ id: 'mine', label: 'Mine', count: null, active: quick === 'mine' }]),
		{ id: 'prod', label: `In ${end}`, count: null, active: quick === 'prod' },
		{ id: 'notprod', label: `Not in ${end}`, count: null, active: quick === 'notprod' },
		{ id: 'rolledback', label: 'Rolled back', count: null, active: quick === 'rolledback' }
	]);

	/* ---- the chart ---- */
	const B = $derived(buckets(wide, range, rec, rec.now, end));
	const frac = (t: number) => plotFrac(B, t);
	/* ticks sit on the bars' own columns (R7-DES-1): the tick for column i is centred at (i + 0.5) / n, the same place the bar is drawn, and names that column's
	   day. The first is the left edge where recording began, the last is today's column. 24h marks hour starts and keeps its edge-to-edge spread. */
	const ticks = $derived.by(() => {
		const n = B.bars.length;
		if (B.unit === 'hour') return [0, 1 / 3, 2 / 3, 1].map((f, i) => ({ text: i === 3 ? 'Now' : clock(B.bars[Math.min(n - 1, Math.floor(f * n))].start), at: null as number | null }));
		const idx = [0, Math.round((n - 1) / 3), Math.round((2 * (n - 1)) / 3), n - 1];
		/* with the recording's tag on the left, the next tick would run into it: it is left out (the tag is the axis's first label) */
		/* a short history has fewer columns than ticks: a middle tick that lands on today's column (or the same column as the one before) is left out, so two labels never print on one bar */
		return idx.flatMap((k, i) => (i === 1 && B.startsAtRecording ? [] : (i === 1 || i === 2) && (k >= n - 1 || k === idx[i - 1]) ? [] : [{ text: i === 3 ? 'Today' : i === 0 && B.startsAtRecording ? `History starts ${dateWord(rec.since)}, ${clock(rec.since)}` : dateWord(B.bars[k].start), at: i === 0 && B.startsAtRecording ? null : (k + 0.5) / n }]));
	});
	/* a range that would only reach further back than the recording draws the same days again: it is off, its title says why */
	const rangeOpts = $derived(RANGES.map((r) => {
		const off = rangeOff(r, rec) && r !== range;
		const short = needed !== null && rangeRank(r) < rangeRank(needed);
		return { value: r, label: RANGE_LABEL[r], disabled: off || short, title: off ? `History starts ${dateWord(rec.since)}` : short ? 'Too short for the cut' : undefined };
	}));

	/* ---- the list ---- */
	let open = $state<Record<number, boolean>>({});
	const incident = $derived(cut !== null ? rows.filter((r) => r.at >= cut - incidentHours * HOUR) : []);
	const hasEarlier = $derived(cut !== null && rows.some((r) => r.at < cut - incidentHours * HOUR));
	const earlierLabel = $derived(cut !== null ? `${clock(cut - (incidentHours + INCIDENT_HOURS) * HOUR)} – ${clock(cut - incidentHours * HOUR)}` : '');
	/* "N after the cut" counts the list's own scope (R7-UX-2): this app, the search, the chips, Mine */
	const afterScope = $derived(cut !== null ? new Set(select(rec, { ...base, range: 'all', before: null }).filter((r) => matches(r, fq, defs, text))) : null);
	const after = $derived(cut !== null && afterScope ? afterCut(rec, cut, (r) => afterScope.has(r), end) : 0);
	/* the stats line and Most changes answer the SAME scope as the list: with a cut, the hours before it (R2-UX-14) */
	const scoped = $derived(cut !== null ? incident : wide);
	const stat = $derived(summary(scoped, end));
	/* an empty window says "None" once, in the list: the card has no figures row (R6-DES-4). Under a cut the list header names its window once
	   ("Prod deploys \u00b7 6h before"), so the card carries no figures for it either (R7-UX-3) */
	const statEmpty = $derived(cut !== null || (stat.reachedProd === 0 && stat.rolledBack === 0));
	/* a cut before the first recorded deploy says so; it never shows a zero as if the hours were quiet (R5-UX-3) */
	const unrecorded = $derived(cut !== null && unrecordedCut(cut, incidentHours, rec, incident.length));
	/* a window that starts before the recording but a cut inside it: "None since recording began 08:42" (R7-UX-6) */
	const straddle = $derived(cut !== null && incident.length === 0 && straddlesStart(cut, incidentHours, rec));
	/* the cut's marker only where the plot holds it; the tag stays inside the plot box, leaning off whichever edge is near (R5-DES-1) */
	const cutIn = $derived(cut !== null && cut >= B.from && cut <= B.end);
	const tagShift = $derived(cut === null ? '-50%' : frac(cut) < 0.05 ? '0' : frac(cut) > 0.95 ? '-100%' : '-50%');
	/* Most changes ranks only when it says something (R3-DES-12): never a list of 1s, never a list where every entry ties */
	const top = $derived.by(() => { const t = busiest(scoped, 4, end); return t.length < 2 || t[0].n <= 1 || t.every((x) => x.n === t[0].n) ? [] : t; });
	/* a strip's rollup: what the rows under it are, each count once; a zero is left out unless it is the only fact */
	/* the no-PR fact is the row's sha, never a rollup (R2-DES-12) */
	const stripWords = (g: DayGroup) => `${g.changes} ${g.changes === 1 ? 'change' : 'changes'} · ${g.inProd} in ${end}`;
	/* a fold earns its place only when it hides 3 or more rows (R4-DES-15): a 32px button that hides one 46px row costs as much as it saves */
	const folds = (g: DayGroup) => g.rows.length - DAY_CAP >= FOLD_MIN;
	const D = $derived(dayGroups(rows, now, end));
	/* a quiet list groups by week (R1-DES-4): one change is not one strip */
	/* stable grouping (R2-UX-17): the scope's own volume decides days or weeks, never a filter */
	const weekly = $derived(quiet(dayGroups(ranged, now, end)));
	const G = $derived(weekly ? weekGroups(rows, now, end) : D);
	const P = $derived(pageOf(G, now, pages));
	/* the track reserves the longest chain of the fleet's apps, the same on the team ledger and an app's History (R7-DES-7) */
	const trackW = $derived.by(() => { const n = Math.max(1, ...Object.values(rec.chains ?? {}).map((c) => c.length), ...rows.map((r) => chainOf(r).length)); return n * 8 + (n - 1) * 14; });
	const cutInput = $derived(cut !== null ? cutValue(cut) : cutValue(now - 40 * 60_000));
	let askCut = $state(false);
	let cutWrap = $state<HTMLElement | null>(null);
	const unrecordedRange = $derived(windowStart(range, now, rec.since) < rec.since);
	const filtered = $derived(fq.clauses.length > 0 || !!fq.q || !!quick || cut !== null);
	/* the cut is typed on the page's own 24-hour clock (R2-UX-17: a datetime-local picker follows the browser's 12-hour locale). It reads what an
	   operator types at 3am (R3-UX-08): a bare "03:15", "yesterday 22:00", the chip's own "Dec 9, 05:00", or a full date; what it cannot read it
	   names, in one line under the field, and the draft stays as typed */
	let cutDraft = $state('');
	let cutBad = $state<string | null>(null);
	function submitCut() {
		const t = readCut(cutDraft, Date.now());
		if (t === null) { cutBad = cutDraft.trim() || ' '; return; }
		cutBad = null; askCut = false;
		const day = readDayCut(cutDraft, Date.now());
		setCut(cutValue(t), day ? day.hours : null);
	}
	/* a click on the chart shows the bar under it, all of it: the cut is the bar's end and the window its whole span (R6-UX-4, R7-DES-2) */
	function cutAtPlot(e: MouseEvent) {
		const el = e.currentTarget as HTMLElement; const r = el.getBoundingClientRect();
		const f = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
		askCut = false; cutBad = null;
		const b = barCut(B, f, Date.now());
		setCut(cutValue(b.cut), b.hours);
	}
	const cutText = (v: string) => v.replace('T', ' ');
</script>

{#snippet dayStrip(g: DayGroup)}
	<li class="sh-day" data-day={g.label}>
		<span class="t-ui-sm text-fg">{g.label}{#if g.date}<span class="text-fg-subtle">{' · '}{g.date}</span>{/if}</span>
		<span class="t-meta tabular-nums text-fg-subtle">{stripWords(g)}</span>
	</li>
{/snippet}

<div class="sh-page" aria-busy={loading || undefined} data-loading={loading || undefined} data-shipped data-chartopen={chartOpen || undefined} data-scope={app ? 'app' : 'all'} data-incident={cut !== null || undefined}>
	<Card icon={ChartOutline} title="Reached {end}" id="shipped-chart" padded={false} class="sh-chartcard">
		{#snippet rollup()}
			<SegmentedControl options={rangeOpts} value={range} onChange={setRange} label="Time range" class="sh-seg-wide" />
			<!-- phone: the chart's toggle lives in the card header, so it is there with or without figures (R7-DES-6) -->
			<button type="button" class="btn btn-ghost btn-xs t-ui-sm sh-charttog" aria-expanded={chartOpen} aria-controls="sh-chartbody" onclick={() => (chartOpen = !chartOpen)}><ChartOutline class="h-3.5 w-3.5" aria-hidden="true" />{chartOpen ? 'Hide chart' : 'Chart'}</button>
		{/snippet}
		<div class="sh-segrow"><SegmentedControl options={rangeOpts} value={range} onChange={setRange} label="Time range" fill /></div>
		<div class="sh-sum t-meta" data-empty={(!loading && (unrecorded || statEmpty)) || undefined}>
			{#if loading}<span class="skel-block h-3.5 w-72" aria-hidden="true"></span>{/if}
			<!-- with a cut the figures count the shaded hours only, so the line names that window in words (R4-UX-05), not by a glyph alone -->
			{#if !loading && !unrecorded && !statEmpty}
<span class="sh-stat"><b class="t-ui text-fg tabular-nums">{stat.reachedProd}</b> <span class="text-fg-muted">{stat.reachedProd === 1 ? 'change reached' : 'changes reached'} {end}</span></span>
<span class="sh-sep">·</span>
<span class="sh-stat">{#if stat.rolledBack > 0}<span class="sh-swatch" aria-hidden="true"></span>{/if}<b class="t-ui text-fg tabular-nums">{stat.rolledBack}</b> <span class="text-fg-muted">rolled back</span></span>
{#if stat.medianMs !== null}<span class="sh-sep">·</span><span class="sh-stat"><b class="t-ui text-fg tabular-nums">{span(stat.medianMs)}</b> <span class="text-fg-muted">median merge to {end}</span></span>{/if}
{/if}
</div>
		<div class="sh-chartbody" id="sh-chartbody" data-open={chartOpen || undefined}>
			<div class="sh-chart">
				<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
				<div class="sh-plot" onclick={cutAtPlot} title="Click a bar to list its prod deploys" role="img" aria-label="Changes that reached {end}, per {B.unit}">
					{#if loading}<span class="skel-block sh-skelplot" aria-hidden="true" data-skel-chart></span>{/if}
					{#if B.startsAtRecording}<span class="sh-rec" style="left:{frac(rec.since) * 100}%"></span>{/if}
					{#if cutIn}
<div class="sh-win" style="left:{frac(cut! - incidentHours * HOUR) * 100}%; width:{(frac(cut!) - frac(cut! - incidentHours * HOUR)) * 100}%"></div>
{/if}
					<div class="sh-bars" style="grid-template-columns:repeat({B.bars.length}, minmax(0, 1fr))">
						{#each B.bars as b (b.start)}
							<div class="sh-col" title="{b.n} reached {end}{b.rb ? `, ${b.rb} rolled back` : ''} · {binWord(b.start, B.unit, now)}">
								{#if b.n > 0}<div class="sh-bar" style="height:{Math.max(4, (b.n / B.max) * 100)}%">{#if b.rb > 0}<span class="sh-rb" style="height:max(4px, {(b.rb / b.n) * 100}%)"></span>{/if}</div>{/if}
							</div>
						{/each}
					</div>
					{#if cutIn}<span class="sh-cut" style="left:{frac(cut!) * 100}%"></span><span class="sh-cutmark t-meta" style="left:{frac(cut!) * 100}%; transform:translateX({tagShift})">{clock(cut!)}</span>{/if}
				</div>
				<div class="sh-xl t-meta" data-placed={B.unit !== 'hour' || undefined}>{#each ticks as t, i (i)}<span style={t.at !== null ? `left:clamp(20px, ${t.at * 100}%, calc(100% - 20px))` : undefined} data-edge={t.at === null ? 'start' : undefined} title={t.at === null && rec.partial ? LESS : undefined}>{t.text}</span>{/each}</div>
			</div>
			{#if top.length && !app}
				<div class="sh-foot">
					<span class="t-meta text-fg-subtle">Most changes</span>
					{#each top as t (t.repo)}
						<a class="sh-busy t-ui-sm" href="/changes/shipped?repo={encodeURIComponent(t.repo)}&range={range}"><RectangleListOutline class="h-3.5 w-3.5 text-fg-subtle" aria-hidden="true" /><span class="text-fg">{t.repo}</span><span class="text-fg-muted tabular-nums">{t.n} {t.n === 1 ? 'change' : 'changes'}</span></a>
					{/each}
				</div>
			{/if}
		</div>
	</Card>

	<div class="sh-qrow">
		<div class="sh-qb"><QueryBar {defs} rows={ranged} {text} query={fq} onchange={setQuery} placeholder={app ? 'Search this app’s changes' : 'Search changes, repos, apps or people'} placeholderShort="Search" label="Search shipped changes" /></div>
		<div class="sh-chips">
			<QuickFilters items={quicks} onpick={setQuick} label="Quick filters" class="sh-quicks" />
			<!-- the cut control and its field are ONE anchored unit (R4-DES-14): the field opens under its own trigger, right-aligned to it,
			     at the toolbar's height (32px, 44px on a phone) with the product's .btn, never on a row of its own across the page -->
			<div class="sh-cutwrap" data-set={cut !== null || undefined} bind:this={cutWrap}>
				{#if cut !== null}
					<button type="button" class="btn btn-secondary btn-sm t-ui-sm sh-chip" onclick={() => setCut(null)} aria-label="Clear before {clock(cut)}"><FlagOutline class="h-3.5 w-3.5" aria-hidden="true" />Before {dateWord(cut)}, {clock(cut)}<CloseOutline class="h-3 w-3" aria-hidden="true" /></button>
				{:else}
					<button type="button" class="btn btn-ghost btn-sm t-ui-sm sh-chip" aria-label="Before a time" aria-expanded={askCut} aria-controls="sh-cutin" onclick={() => { askCut = !askCut; cutDraft = cutText(cutInput); cutBad = null; }}><FlagOutline class="h-3.5 w-3.5" aria-hidden="true" /><span class="sh-cutlabel">Before a time</span></button>
				{/if}
				{#if askCut && cut === null}
					<form class="sh-cutin t-meta" id="sh-cutin" onsubmit={(e) => { e.preventDefault(); submitCut(); }}>
						<!-- svelte-ignore a11y_autofocus -->
						<input type="text" autocomplete="off" spellcheck="false" autofocus bind:value={cutDraft} oninput={() => (cutBad = null)} placeholder="03:15 or yesterday 22:00" aria-label="Cut time: a time today, yesterday 22:00, or 2026-12-09 03:15" aria-invalid={cutBad !== null || undefined} aria-describedby={cutBad !== null ? 'sh-cuterr' : undefined} />
						<button type="submit" class="btn btn-secondary btn-sm t-ui-sm sh-cutset">Set</button>
						{#if cutBad !== null}<span id="sh-cuterr" class="sh-cuterr text-fg-muted" role="alert">{cutBad.trim() ? `Could not read ${cutBad.trim()}. Try 03:15 or ${cutText(cutInput).slice(0, 10)} 03:15` : 'Type a time, like 03:15'}</span>{/if}
					</form>
				{/if}
			</div>
		</div>
	</div>

	{#if loading}
		<!-- the changes are on their way: row-shaped placeholders in the list card, the shape the loaded day list will have -->
		<section class="sh-card" data-skel-list aria-hidden="true">
			<div class="sh-skday"><span class="skel-block h-3.5 w-20"></span><span class="skel-block h-3 w-16"></span></div>
			{#each [0, 1, 2, 3, 4] as i (i)}<div class="sh-skrow"><span class="skel-block h-4 w-4 shrink-0"></span><span class="skel-block h-3.5" style="width:{[52, 40, 60, 46, 34][i]}%"></span><span class="skel-block ml-auto h-3 w-24 shrink-0"></span></div>{/each}
		</section>
	{:else if cut !== null}
		<!-- the incident cut: every prod deploy before the cut, newest first, PR or not (rollbacks and manual deploys are rows too) -->
		<section data-section="incident" class="sh-card" aria-label="Prod deploys before the cut">
			<ul class="change-rows sh-rows" style="--sr-track-w:{trackW}px">
				<li class="sh-day sh-cutrow"><span class="t-ui-sm text-fg"><FlagOutline class="h-3.5 w-3.5 text-fg-muted" aria-hidden="true" />Prod deploys · {incidentHours}h before</span>{#if after && !unrecorded}<span class="t-meta tabular-nums text-fg-subtle">{after} after the cut, not listed</span>{/if}</li>
				{#each incident as r (r.id)}<ShippedRow row={r} {cut} showApp={!app} />{/each}
				{#if !incident.length}<li class="sh-empty t-meta text-fg-muted">{unrecorded && !straddle ? 'Before kept history' : straddle ? `None since history starts ${clock(rec.since)}` : 'None'}{#if unrecorded && !straddle}<span class="sh-phone">{' · history starts '}{dateWord(rec.since)}, {clock(rec.since)}</span>{/if}</li>{/if}
				{#if hasEarlier}<li class="sh-fold"><button type="button" class="btn btn-secondary btn-sm t-ui-sm" onclick={() => extra++}><ClockOutline class="h-4 w-4" aria-hidden="true" />Older: {earlierLabel}</button></li>{/if}
			</ul>
		</section>
	{:else if P.shown.length}
		<!-- ONE list card, a strip per day (R1-DES-4): a quiet app is not 8 card shells for 9 changes -->
		<section class="sh-card" data-section="days" aria-label="Shipped changes by day">
			<ul class="change-rows sh-rows" style="--sr-track-w:{trackW}px">
				{#each P.shown as g (g.key)}
					{@render dayStrip(g)}
					{#each open[g.key] || !folds(g) ? g.rows : g.rows.slice(0, DAY_CAP) as r (r.id)}<ShippedRow row={r} showApp={!app} {weekly} />{/each}
					{#if folds(g)}
						<li class="sh-fold"><button type="button" class="btn btn-secondary btn-sm t-ui-sm" aria-expanded={!!open[g.key]} onclick={() => (open[g.key] = !open[g.key])}><ChevronDownOutline class="h-4 w-4 {open[g.key] ? 'rotate-180' : ''}" aria-hidden="true" />{open[g.key] ? 'Show fewer' : `Show ${g.rows.length - DAY_CAP} more from ${['Today', 'Yesterday', 'This week', 'Last week'].includes(g.label) ? g.label.toLowerCase() : g.label}`}</button></li>
					{/if}
				{/each}
{#if P.olderLabel}<li class="sh-fold"><button type="button" class="btn btn-secondary btn-sm t-ui-sm" onclick={() => pages++}><ClockOutline class="h-4 w-4" aria-hidden="true" />Older: {P.olderLabel}</button></li>
{:else if unrecordedRange}<li class="sh-fold sh-phone"><span class="t-meta text-fg-subtle sh-start" title={rec.partial ? LESS : undefined}><ClockOutline class="h-3.5 w-3.5" aria-hidden="true" />History starts {dateWord(rec.since)}, {clock(rec.since)}</span></li>{/if}
</ul>
</section>
	{:else}
		<div class="empty" data-list-empty data-github-absence={ab?.kind}>
			<ClockOutline class="h-5 w-5 text-fg-disabled" aria-hidden="true" />
			{#if ab && !filtered}
				<p class="t-ui text-fg">{ab.title}</p>
				<p class="t-meta text-fg-subtle">{ab.sentence}</p>
				{#if ab.connect}<ConnectGithubAction class="mt-3" />{/if}
			{:else}
				<p class="t-ui text-fg">{filtered ? 'No changes match' : 'Nothing shipped yet'}</p>
				<p class="t-meta text-fg-subtle">{filtered ? 'Clear a filter to see more.' : 'Changes appear here as they deploy.'}</p>
			{/if}
		</div>
	{/if}
</div>

<!-- the cut field closes like any popover: Escape, or a press outside it -->
<svelte:window onkeydown={(e) => { if (askCut && e.key === 'Escape') askCut = false; }} onpointerdown={(e) => { if (askCut && cutWrap && !cutWrap.contains(e.target as Node)) askCut = false; }} />

<style>
	.sh-page { display: flex; min-width: 0; flex-direction: column; gap: 32px; }
	.sh-sum { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding: 12px 16px; border-bottom: 1px solid var(--k-line); }
	.sh-sum b { font-weight: 600; }
	.sh-stat { display: inline-flex; align-items: center; gap: 4px; }
	/* an empty window, or a cut before the recording: the list says "None" / "Not recorded" once, so the card has no figures row, and on a phone no lone Chart toggle (R6-DES-4) */
	.sh-sum[data-empty] { display: none; }
	/* "Recording began" is said once per screen (R6-DES-5): the chart's first tick on a wide screen, the list's last line on a phone with the chart folded */
	@media (min-width: 640px) { .sh-phone { display: none; } }
	@media (max-width: 639.98px) { [data-chartopen] .sh-phone { display: none; } }
	.sh-sep { color: var(--k-fg-disabled); }
	.sh-charttog { display: none; gap: 6px; }
	.sh-chart { padding: 28px 16px 12px; }
	.sh-plot { position: relative; height: 120px; cursor: crosshair; }
	.sh-skelplot { position: absolute; inset: 0; display: block; }
	[data-loading] .sh-plot { cursor: default; }
	.sh-skday, .sh-skrow { display: flex; align-items: center; gap: 12px; padding: 0 16px; }
	.sh-skday { min-height: 32px; justify-content: space-between; border-bottom: 1px solid var(--k-line-subtle); background: var(--k-ground); }
	.sh-skrow { height: 57px; }
	.sh-skrow + .sh-skrow { border-top: 1px solid var(--k-line-subtle); }
	.sh-bars { position: absolute; inset: 0; display: grid; gap: 2px; align-items: end; }
	/* a bar never swells into a block on a wide screen: 32px at most, centred in its bucket */
	.sh-col { height: 100%; display: flex; align-items: flex-end; justify-content: center; }
	.sh-bar { position: relative; width: 100%; max-width: 32px; min-width: 1px; background: var(--k-fg-subtle); opacity: 0.7; border-radius: 2px 2px 0 0; overflow: hidden; }
	/* rolled back: the amber cap is the rolled-back SHARE of the bar (R8-DES-7), at least 4px so one rollback in a tall bar still shows */
	.sh-rb { position: absolute; top: 0; left: 0; right: 0; height: 4px; background: var(--k-warning-solid); }
	/* where kept history starts (each rollout keeps its last 10 deploys; the earliest point every app still covers): the axis's own left edge, a 1px dashed line (b-rework's weight), its caption above */
	.sh-rec { position: absolute; top: 0; bottom: 0; border-left: 1px dashed var(--k-fg-subtle); }
	/* the rolled-back cap's key on the stats line: one mark, no sentence (R2-DES-14) */
	.sh-swatch { display: inline-block; width: 10px; height: 4px; border-radius: 1px; background: var(--k-warning-solid); margin-right: 2px; align-self: center; }
	/* the cut's window (R7-DES-9): a faint tint behind the bars, never a block as tall as the plot, and a 2px bracket on the axis under it */
	.sh-win { position: absolute; top: 0; bottom: -4px; background: color-mix(in oklab, var(--k-fg) 3.5%, transparent); border-bottom: 2px solid color-mix(in oklab, var(--k-fg) 28%, transparent); }
	.sh-cut { position: absolute; top: 0; bottom: 0; border-left: 1.5px solid var(--k-fg); }
	.sh-cutmark { position: absolute; top: -24px; transform: translateX(-50%); padding: 0 6px; border-radius: 4px; background: var(--k-inverse); color: var(--k-fg-inverse); line-height: 20px; }
	.sh-xl { display: flex; justify-content: space-between; margin-top: 8px; color: var(--k-fg-subtle); }
	/* day ticks (R7-DES-1) sit on their bar's column, centred on it (kept 20px inside the plot at its edges); recording's own tag starts at the plot's left edge */
	.sh-xl[data-placed] { position: relative; height: 16px; display: block; }
	.sh-xl[data-placed] > span { position: absolute; top: 0; transform: translateX(-50%); white-space: nowrap; }
	.sh-xl[data-placed] > span[data-edge='start'] { left: 0; transform: none; }
	.sh-foot { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 12px 16px; border-top: 1px solid var(--k-line); }
	.sh-busy { display: inline-flex; align-items: center; gap: 6px; padding: 2px 8px; border: 1px solid var(--k-line); border-radius: 6px; text-decoration: none; }
	.sh-busy:hover { background: var(--k-hover); }
	.sh-segrow { display: none; }
	/* the toolbar: search, then the chips right beside it (never pushed to the far edge of a wide screen) */
	.sh-qrow { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; margin-bottom: -16px; }
	.sh-qb { flex: 0 1 40rem; min-width: 18rem; }
	.sh-chips { display: flex; align-items: center; gap: 4px; min-width: 0; }
	/* R6-DES-3: from 1024 the toolbar never wraps. The chips keep their size; the search box shrinks first (down to 12rem), so a cut chip's longer label
	   (187px against 123) cannot push five chips onto a second row at 1440 with a classic 15px scrollbar */
	@media (min-width: 1024px) { .sh-qrow { flex-wrap: nowrap; } .sh-qb { min-width: 12rem; } .sh-chips { flex: none; } }
	:global(.sh-quicks) { flex-wrap: nowrap !important; }
	.sh-chip { gap: 6px; white-space: nowrap; }
	/* the cut field is a small popover under its own trigger, right edges aligned (R4-DES-14); the popover vocabulary is the product's
	   overlay ground + overlay shadow, 8px radius; field and Set share the toolbar's 32px (44px on a phone) */
	.sh-cutwrap { position: relative; display: inline-flex; }
	.sh-cutin { position: absolute; z-index: 20; top: calc(100% + 6px); right: 0; display: flex; flex-wrap: wrap; align-items: center; gap: 8px; width: 20rem; padding: 8px; border: 1px solid var(--k-line); border-radius: 8px; background: var(--k-overlay, var(--k-surface)); box-shadow: var(--k-shadow-overlay); }
	.sh-cuterr { flex: 1 1 100%; padding: 0 2px; }
	.sh-cutin input { flex: 1 1 0; min-width: 0; height: 32px; border: 1px solid var(--k-line-strong); border-radius: 8px; background: var(--k-surface); color: var(--k-fg); padding: 0 10px; font-size: 16px; font-variant-numeric: tabular-nums; }
	.sh-cutin input[aria-invalid] { border-color: var(--k-danger-solid, var(--k-line-strong)); }
	.sh-cutset { flex: none; }
	@media (min-width: 640px) { .sh-cutin input { font-size: 13px; } }
	.sh-card { border: 1px solid var(--k-line); border-radius: 8px; background: var(--k-surface); overflow: hidden; }
	/* the ledger's grid: ChangeRow's, with the mark track (the reach track, max-content) moved BEFORE the env tag */
	.sh-rows { grid-template-columns: 8px 20px minmax(0, 1fr) max-content max-content minmax(0, max-content) minmax(40px, max-content) 8px; padding: 0; }
	.sh-rows :global(.crow > *) { grid-row: 1; }
	.sh-rows :global(.crow-mark) { grid-column: 4; }
	.sh-rows :global(.crow-tag) { grid-column: 5; }
	/* a day strip (ActivityDayHeader's proportions) inside the one list */
	.sh-day { grid-column: 1 / -1; display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 32px; padding: 0 16px; background: var(--k-ground); border-top: 1px solid var(--k-line-subtle); border-bottom: 1px solid var(--k-line-subtle); }
	.sh-day:first-child { border-top: 0; }
	.sh-day + :global(.crow) { border-top: 0; }
	/* one app's own History (R3-DES-13): no lead glyph; the empty 0px track's gap is taken back so the title sits on the strip's 16px edge */
	[data-scope='app'] .sh-rows { grid-template-columns: 8px 0px minmax(0, 1fr) max-content max-content minmax(0, max-content) minmax(40px, max-content) 8px; }
	[data-scope='app'] .sh-rows :global(.crow .crow-id) { margin-left: -8px; padding-left: 0; }
	.sh-day > span { display: inline-flex; align-items: center; gap: 6px; min-width: 0; white-space: nowrap; }
	.sh-day > span:last-child { overflow: hidden; text-overflow: ellipsis; }
	.sh-fold, .sh-empty { grid-column: 1 / -1; padding: 12px 16px; border-top: 1px solid var(--k-line-subtle); list-style: none; }
	.sh-fold .btn { gap: 6px; }
	.sh-start { display: inline-flex; align-items: center; gap: 6px; }
	.empty { display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 32px 16px; text-align: center; border: 1px solid var(--k-line); border-radius: 8px; }
	.empty p { margin: 0; }
	/* a wide screen (R6-DES-2, R7-DES-4, R7-DES-5): from 1920 the chart card and the list are two fluid sections side by side, like In flight's main and Landed
	   (2fr / 3fr at every width, never 1:1; no fixed rail). Below 1920 the list is the card's full width with nothing capped, so no strip is left dead. The ONE
	   list stays one column; the card follows the reader down as the list scrolls. */
	@media (min-width: 1920px) {
		.sh-page { display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 3fr); column-gap: 24px; row-gap: 16px; align-items: start; grid-auto-rows: auto; }
		.sh-page > :global(.sh-chartcard) { grid-column: 1; grid-row: 1 / span 2; position: sticky; top: 16px; }
		.sh-page > .sh-qrow { grid-column: 2; grid-row: 1; margin-bottom: 0; }
		.sh-page > .sh-card, .sh-page > .empty { grid-column: 2; grid-row: 2; }
	}
	@media (max-width: 639.98px) {
		.sh-segrow { display: block; padding: 12px 16px 0; }
		:global(.sh-chartcard .seg.sh-seg-wide) { display: none; }
		.sh-busy:nth-of-type(n + 3) { display: none; }
		.sh-sum { border-bottom: 0; column-gap: 12px; row-gap: 4px; }
		.sh-sum .sh-sep { display: none; }
		/* phone: the chart folds behind its stats line, so the first change is above the fold (R1-DH-07) */
		.sh-charttog { display: inline-flex; }
		.sh-chartbody:not([data-open]) { display: none; }
		.sh-chartbody { border-top: 1px solid var(--k-line); }
		.sh-xl:not([data-placed]) span:nth-child(even) { display: none; }
		.sh-xl[data-placed] > span:not(:first-child):not(:last-child) { display: none; }
		/* the toolbar (R3-DES-11: no orphan chip): the cut control rides the search row, the four quick filters own the row under it and fit on
		   one line at 390 (never a sideways scroller, R2-UX-13). The chips box dissolves so its two parts can take their own rows. */
		.sh-qrow { row-gap: 8px; column-gap: 8px; }
		.sh-qb { flex: 1 1 0; min-width: 0; order: 1; }
		/* R7-DES-8: a lone repo token and the text field stay on ONE line (the token's own x clears it, the field has no second); the field is a click target after the token, never a second line */
		.sh-qb :global(.qb-in.has-toks) { min-width: 0; flex: 1 1 0; }
		.sh-qb :global(.qb-in.has-toks::placeholder) { color: transparent; }
		.sh-qb :global(.qb-box:not(:has(.qb-clear))) { padding-right: 8px; }
		.sh-chips { display: contents; }
		.sh-chips > .sh-cutwrap { order: 2; flex: none; }
		.sh-cutwrap > :global(.sh-chip) { height: 44px; }
		/* R8-DES-4: a SET cut chip has a long label ("Before Dec 6, 23:59"): it takes its own line under the search box, so the box keeps the full width and a
		   repo token keeps its whole name (the box was 156px with "Repo: pay..."); the unset flag stays beside the box */
		.sh-chips > .sh-cutwrap[data-set] { flex: 1 1 100%; }
		/* R6-UX-7: the unset cut control is its flag alone on a phone (it names itself to a screen reader), so a repo token keeps its whole name beside it (the QueryBar's own
		   rule puts the text field on a second line under a token, as on every list) */
		.sh-cutwrap > :global(.btn-ghost.sh-chip) { width: 44px; padding: 0; justify-content: center; }
		.sh-cutlabel { display: none; }
		.sh-chips > :global(.sh-quicks) { order: 3; flex: 1 1 100%; flex-wrap: nowrap !important; }
		/* phone: the field spans the content width (358px at 390), still hanging from its trigger's right edge */
		.sh-cutin { width: calc(100vw - 32px); }
		.sh-cutin input, .sh-cutset { height: 44px; }
		.sh-day { flex-wrap: wrap; row-gap: 0; padding: 6px 16px; }
		/* phone rows: title and time on the first line, the state (mark . tag . word) on a second line under the title, never squeezing it */
		.sh-rows { grid-template-columns: minmax(0, 1fr); }
		.sh-rows :global(.crow) { grid-template-columns: 20px max-content max-content minmax(0, 1fr) max-content; column-gap: 8px; row-gap: 6px; padding: 12px 16px; }
		.sh-rows :global(.crow > *) { grid-row: 1; }
		.sh-rows :global(.crow-glyph) { grid-column: 1; align-self: start; margin-top: 2px; }
		.sh-rows :global(.crow .crow-id) { grid-column: 2 / 5; padding-left: 0; }
		.sh-rows :global(.crow-age) { grid-column: 5; align-self: start; margin-top: 2px; }
		.sh-rows :global(.crow-mark) { grid-column: 2; grid-row: 2; }
		.sh-rows :global(.crow-tag) { grid-column: 3; grid-row: 2; }
		.sh-rows :global(.crow-word) { grid-column: 4; grid-row: 2; overflow: hidden; text-overflow: ellipsis; }
		/* identity at phone width, ONE rule on every ledger surface (R2-DES-10, R3-UX-12): the app never truncates and the author keeps avatar +
		   name; the meta wraps WHOLE items. Each item carries its "·" in front of it, and a wrapped line's leading "·" falls in the 16px the
		   wrapper clips (ChangeIdentity), so no line ever ends or starts on a separator (R3-DES-11) */
		.sh-rows :global(.cid-meta) { flex-wrap: wrap !important; row-gap: 2px; overflow: visible !important; }
		.sh-rows :global(.cid-pair), .sh-rows :global(.cid-app) { flex: none !important; max-width: none !important; }
		.sh-rows :global(.cid-app-n) { overflow: visible; text-overflow: clip; }
		.sh-rows :global(.cid-who-n) { position: static !important; width: auto !important; height: auto !important; overflow: visible !important; clip: auto !important; }
		[data-scope='app'] .sh-rows :global(.crow) { grid-template-columns: 0px max-content max-content minmax(0, 1fr) max-content; padding-left: 8px; }
		[data-scope='app'] .sh-rows :global(.crow .crow-id) { margin-left: 0; }
	}
</style>
