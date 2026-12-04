<script lang="ts">
	/**
	 * PROGRESS (app-pipeline r0; lineage: the Stages graph of change-stages r1-r2, 51c97714) — "how far has this release got: which places run it,
	 * which one is moving now, where is it held, what has it not reached yet?", drawn as ONE canvas on the App page's Progress tab.
	 * overview-film/progress (2026-11-29): drawn as the landing film's Environments chapter (film5.js `progressPanel`, frame 6.8 s):
	 *   - the card IS the canvas: no release rail beside it, no strip above it, no release line (author, age) inside it. The release is
	 *     picked where the rollup already names it ("2 of 7 places on [4.46.0 ▾]", lineage: r3-progress-2); the releases in flight open
	 *     as a menu under that button on press only, so nothing on the page ever scrolls sideways.
	 *   - the block is the film's: env chips at 1.35x over a hairline, "Wave N" at 17px, tiles of 100px rows, a 22px mark, the place's name
	 *     21px/600 and ONE state word 16px/500 (no ages, no step counts, no build where the word says "Not reached"), 1.5px connectors that
	 *     turn green out of a tile whose places are all deployed, the release entering dev from the canvas edge, and the held gate drawn on
	 *     the connector into a tier whose first place is held by a rule. Every size is the film's times one factor `s`, decided by the
	 *     canvas width and the column count only (s = FILM.maxScale 0.8, the scale the film is SHOWN at, when the block fits; down to 0.65; narrower = the stacked list).
	 *   - the block sits centred on a dotted canvas that runs to the bottom of the viewport (>= 640px), as the film's card does.
	 * ROLE: the page's centrepiece. REFERENCE: the Gates tab's dotted canvas (`.canvas-dots`), GitHub Actions' run graph, Vercel's
	 * deployment steps (one mark + word per step). Card grammar (47px header, 16px icon, right rollup) is `Card`.
	 * Columns, lanes and the order of places come from TOPOLOGY (`stagesOf`), never from state: a state change repaints a mark, a word, a
	 * connector's ink or the gate's glyph; it never moves, adds or drops anything (the gaps are reserved whether a gate holds or not).
	 */
	import { hueInk } from '$lib/view-models/state-tone';
	import Card from '$lib/components/Card.svelte';
	import CauseText from '$lib/components/CauseText.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import AppGlyph from '$lib/components/AppGlyph.svelte';
	import WaveMark from '$lib/components/WaveMark.svelte';
	import StatusMark from '$lib/components/StatusMark.svelte';
	import { waveMark } from '$lib/view-models/wave-mark';
	import { page } from '$app/state';
	import { href as toHref } from '$lib/paths';
	import Avatar from '$lib/components/Avatar.svelte';
	import { avatarSrc } from '../data';
	import { ChevronDoubleRightOutline, ChevronRightOutline, ChevronDownOutline, CheckOutline } from 'flowbite-svelte-icons';
	import { envTheme } from '../rollout-view';
	import { filmScale, FILM, siteMarkOf, placeInk, type Stages, type StageState, type StagePlace, type StageColumn, type ReleaseLine, type RailItem } from './stages-model';

	let { stages, release = null, rail = null, class: className = '', title = 'Progress', icon = ChevronDoubleRightOutline, fill = true, height = undefined, picker = true, entry = true, envTag = true, compact = false, rollup: rollupOverride = undefined, waitWord = undefined }: { /** ADDITIVE (Home's Now moving, r4: one fact once, the next wave's countdown lives on the tile it starts, not in Up next): a waiting place for which this returns a time is drawn with `waitWord` (a Countdown) in place of "Not reached"; the Progress tab never passes it */ waitWord?: { when: (p: StagePlace) => number | null; word: import('svelte').Snippet<[number]> }; /** ADDITIVE (Home): `entry` = the release's entry stub at the first tile's left edge; `envTag` = the env chip row (false: one same-named place, the tile says it) */ entry?: boolean; envTag?: boolean; /** `compact` = Home's tighter rows and air (rows 76 units, not 100); the Progress tab keeps the film's */ compact?: boolean; /** ADDITIVE (Home's Now moving; every default keeps the other pages as they were): the card's title and 16px icon; `fill` = the canvas runs to the viewport's bottom (false: its own height, or `height` px at least); `picker` = the release is a menu button (false: plain text); `rollup` replaces the default rollup */ title?: string; icon?: typeof ChevronDoubleRightOutline; fill?: boolean; height?: number; picker?: boolean; rollup?: import('svelte').Snippet; stages: Stages; /** the selected release's line (app scope): only its change page is read, at the foot of the picker */ release?: ReleaseLine | null; /** the releases in flight (app scope, oldest first): the picker's rows */ rail?: RailItem[] | null; class?: string } = $props();

	/* THE PICKER: the rollup's release is a button when there is another release to pick */
	const inRail = $derived(!!rail?.some((it) => it.build === stages.release));
	const canPick = $derived(picker && !!stages.release && !!rail && rail.length + (inRail ? 0 : 1) >= 2);
	let pickOpen = $state(false);
	let pickEl = $state<HTMLElement | null>(null);
	/* a pick (or any release change) closes the menu */
	$effect(() => { void stages.release; pickOpen = false; });
	$effect(() => {
		if (!pickOpen) return;
		const away = (e: PointerEvent) => { if (pickEl && !pickEl.contains(e.target as Node)) pickOpen = false; };
		const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { pickOpen = false; pickEl?.querySelector<HTMLElement>('[data-release-picker]')?.focus(); } };
		window.addEventListener('pointerdown', away, true);
		window.addEventListener('keydown', esc);
		return () => { window.removeEventListener('pointerdown', away, true); window.removeEventListener('keydown', esc); };
	});
	/* a row's link keeps every other query param (calm=1 ...) and sets release */
	const railHref = (build: string) => { const sp = new URLSearchParams(page.url.search); sp.set('release', build); return page.url.pathname + '?' + sp.toString(); };

	const multiApp = $derived(stages.lanes.length > 1);
	const LABEL = 168;
	/* the canvas's width */
	let w = $state(0);
	/* THE FILM'S SCALE: one factor for every size of the graph, from the canvas width and the column count only */
	const tierGaps = $derived(stages.columns.reduce((n, _, i) => n + (i > 0 && stages.columns[i - 1].tier !== stages.columns[i].tier ? 1 : 0), 0));
	const waveGaps = $derived(Math.max(0, stages.columns.length - 1 - tierGaps));
	const s = $derived(filmScale(w, stages.columns.length, tierGaps, waveGaps, multiApp ? LABEL + FILM.gapTier : 0));
	const horizontal = $derived(w === 0 || s >= FILM.minScale);
	/* the gap before column i: a wave gap inside a tier, a tier gap (room for the gate) between tiers */
	const gapBefore = (i: number) => (i > 0 && stages.columns[i - 1].tier === stages.columns[i].tier ? FILM.gapWave : i > 0 ? FILM.gapTier : 0) * s;
	const px = (n: number) => n.toFixed(2) + 'px';
	const base = $derived(multiApp ? 3 : 1);
	const track = (i: number) => base + 2 * i;
	const gridCols = $derived((multiApp ? [LABEL, FILM.gapTier * s].map(px).join(' ') + ' ' : '') + stages.columns.map((_, i) => (i ? px(gapBefore(i)) + ' ' : '') + 'minmax(' + px(FILM.tile * s) + ', ' + px(FILM.cap) + ')').join(' '));

	/* tier groups: one env chip spans all of a tier's wave columns; "Wave N" labels sit over each wave column of a multi-wave tier */
	const groups = $derived.by(() => {
		const out: { tier: StageColumn['tier']; label: string; first: number; last: number; multi: boolean }[] = [];
		stages.columns.forEach((c, i) => {
			const g = out[out.length - 1];
			if (g && g.tier === c.tier) g.last = i;
			else out.push({ tier: c.tier, label: c.label, first: i, last: i, multi: c.multi });
		});
		return out;
	});
	const anyMulti = $derived(groups.some((g) => g.multi));
	const laneRow = (li: number) => 2 + (anyMulti ? 1 : 0) + li;
	const ATTR: Record<StageState, string> = { deployed: 'done', checking: 'checking', paused: 'held', deploying: 'deploying', held: 'held', approval: 'waiting', failed: 'failed', notreached: 'not-reached', notaffected: 'not-affected', replaced: 'not-affected' };
	const colKey = (i: number) => `${stages.columns[i].tier}:${stages.columns[i].wave ?? 0}`;
	/* a lane's connector runs from its first tile to its last; an empty cell between two tiles lets it pass through */
	const passes = (cells: unknown[], i: number) => !cells[i] && cells.slice(0, i).some(Boolean) && cells.slice(i + 1).some(Boolean);
	const hasPrev = (cells: unknown[], i: number) => cells.slice(0, i).some(Boolean);
	type Cell = { places: StagePlace[] } | null;
	/* the connector INTO tile i is green when the tile it leaves has every place deployed (the release, or newer, at rest) */
	const okIn = (cells: Cell[], i: number) => { const prev = [...cells.slice(0, i)].reverse().find(Boolean); return !!prev && prev.places.every((p) => p.state === 'deployed'); };
	/* the GATE on the connector into a tier: drawn only while the tier's first place (the one the connector meets) is held by a rule */
	const gateAt = (cells: Cell[], i: number) => i > 0 && stages.columns[i - 1].tier !== stages.columns[i].tier && cells[i]?.places[0]?.state === 'held' && hasPrev(cells, i);
	/* the place's one state word: the cause of a hold, "Not reached" bare (the build an unreached place still runs is not this release's story), or the word and the build it is on when that is not the release */
	const tailOf = (p: StagePlace) => (p.state === 'notreached' && !/^(Checking|Paused|Deploying)$/.test(p.word) ? null : p.build);
	/* the row's mark: the film's tick disc for a deployed place, StatusMark's discs for every state in flight or held, a small ring for one not reached */
	const markOf = (p: StagePlace): 'ok' | 'wait' | 'held' | 'paused' | 'deploying' | 'checking' | 'failed' | 'approval' => (p.state === 'deployed' ? 'ok' : p.state === 'notreached' || p.state === 'notaffected' || p.state === 'replaced' ? 'wait' : p.state);
	/* THE GATE'S ONE PULSE (landing thread, 2026-11-29): no ring at rest, on load or on navigation; a hold that ARRIVES while the page is
	   watched rings once (one 900ms ring, `.stg-gate-pulse`), then the gate is still. Keyed by column; a gate that clears forgets its pulse, so
	   a later hold rings again. Off under prefers-reduced-motion (CSS). */
	const gateKeys = $derived(stages.lanes.length === 1 ? stages.columns.map((_, i) => i).filter((i) => gateAt(stages.lanes[0].cells, i)).map(colKey) : []);
	let pulse = $state(new Set<string>());
	let seenGates: Set<string> | null = null;
	$effect(() => {
		const now = new Set(gateKeys);
		const prev = seenGates;
		seenGates = now;
		if (!prev) return;
		const next = new Set([...pulse].filter((k) => now.has(k)));
		for (const k of now) if (!prev.has(k)) next.add(k);
		if (next.size !== pulse.size || [...next].some((k) => !pulse.has(k))) pulse = next;
	});
	/* THE LIST'S CONNECTOR: the distance from the tile above to this one (the tier gap, the chip row and the wave row when they stand between) */
	const L = { tierGap: 24, chip: 20, gap: 6, wave: 16 };
	const upOf = (firstOfTier: boolean, multi: boolean) => (firstOfTier ? L.tierGap + L.chip + L.gap : L.gap) + (multi ? L.wave + 4 : 0);
	/* the canvas runs to the bottom of the viewport (>= 640px), as the film's card does; measured from where the canvas starts, never animated */
	let canvasEl = $state<HTMLElement | null>(null);
	let fillH = $state(0);
	$effect(() => {
		const e = canvasEl;
		if (!e || !fill) { fillH = 0; return; }
		const fit = () => { fillH = innerWidth >= 640 ? Math.max(0, Math.floor(innerHeight - (e.getBoundingClientRect().top + scrollY) - 24 - 1)) : 0; };
		fit();
		addEventListener('resize', fit);
		return () => removeEventListener('resize', fit);
	});
</script>

{#snippet mark(p: StagePlace)}
	{@const m = markOf(p)}
	{#if m === 'ok'}
		<svg class="stg-ok" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="7.5" /><path d="M4.9 8.2l2.1 2.1 4-4.3" /></svg>
	{:else if m === 'wait'}
		<svg class="stg-wait" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="4.25" /></svg>
	{:else if m === 'approval'}
		<StatusMark state="approval" tone="held" yours={!!p.yours} />
	{:else}
		<StatusMark state={m} recovered={p.recovered} />
	{/if}
{/snippet}

{#snippet tierHead(g: { tier: StageColumn['tier']; label: string; first: number; last: number })}
	<div class="stg-ch flex min-w-0 items-center" data-stage-col={g.tier}>
		<span class="stg-chip"><Chip role="env" theme={envTheme(g.tier)} label={g.label} /></span>
		<span class="stg-hair h-px min-w-0 flex-1 bg-line" aria-hidden="true"></span>
	</div>
{/snippet}

{#snippet waveHead(i: number)}
	<span class="stg-wave whitespace-nowrap text-fg-muted" data-stage-col={colKey(i)}>Wave {stages.columns[i].wave}</span>
{/snippet}

{#snippet row(p: StagePlace, sep: boolean, withApp: boolean)}
	{@const tail = tailOf(p)}
	<a href={toHref(p.href)} aria-current={p.here ? 'location' : undefined} class="stg-row {p.here ? 'stg-here' : ''} {sep ? 'border-t border-line-subtle' : ''} hover:bg-hover" data-stage-row="{p.app}|{p.href}" data-stage-state={ATTR[p.state]}>
		<span class="stg-mark" aria-hidden="true">{@render mark(p)}</span>
		<span class="stg-txt flex min-w-0 flex-col">
			<span class="stg-name flex min-w-0 items-center gap-2 {p.state === 'notreached' ? 'text-fg-muted' : 'text-fg'}">{#if withApp}<AppGlyph name={p.app} size={20} class="shrink-0" /><span>{p.app}</span>{#if p.name !== p.tier && p.name !== 'production'}<span class="t-meta text-fg-subtle">{p.name}</span>{/if}{:else}<span>{p.name}</span>{/if}</span>
			<span class="stg-l2 {p.state === 'deployed' && !p.ahead ? 'text-fg-muted' : placeInk(p)}" title={p.word + (tail ? ' ' + tail : '')}>{#if p.cause}<CauseText parts={p.cause} />{:else if waitWord && p.state === 'notreached' && waitWord.when(p) !== null}{@render waitWord.word(waitWord.when(p)!)}{:else}{p.word}{/if}{#if tail}{' '}<span class="stg-build whitespace-nowrap text-fg-muted">{tail}</span>{/if}</span>
		</span>
	</a>
{/snippet}

{#snippet gate(key: string)}
	<span class="stg-gate {pulse.has(key) ? 'stg-gate-pulse' : ''}" data-stage-gate="held" data-gate-pulse={pulse.has(key) ? '' : undefined} role="img" aria-label="Held by a rule"><span class="stg-gate-m"><StatusMark state="held" /></span></span>
{/snippet}

{#snippet tile(li: number, ci: number)}
	{@const cells = stages.lanes[li].cells}
	{@const cell = cells[ci]}
	{#if cell}
		<div class="stg-tile {hasPrev(cells, ci) ? (horizontal ? 'stg-link' : multiApp ? '' : 'stg-vlink') : ''} {okIn(cells, ci) ? 'stg-ok-in' : ''} {cell.places.some((p) => p.live) ? 'is-live' : ''} {cell.places.every((p) => p.state === 'notreached') ? 'stg-quiet' : ''} min-w-0" style="--g: {px(gapBefore(ci))}" data-stage-tile="{stages.lanes[li].app}|{colKey(ci)}" style:grid-column={horizontal ? track(ci) : undefined} style:grid-row={horizontal ? laneRow(li) : undefined}>
			{#if entry && horizontal && ci === cells.findIndex(Boolean)}<span class="stg-entry" aria-hidden="true"></span>{/if}
			{#if horizontal && gateAt(cells, ci)}{@render gate(colKey(ci))}{/if}
			{#each cell.places as p, pi (p.href)}
				{@render row(p, pi > 0, false)}
			{/each}
		</div>
	{:else}
		<div class="stg-ph {passes(cells, ci) ? 'stg-link stg-pass' : ''}" style="--g: {px(gapBefore(ci))}; --gr: {px(gapBefore(ci + 1))}" style:grid-column={horizontal ? track(ci) : undefined} style:grid-row={horizontal ? laneRow(li) : undefined} aria-hidden="true"></div>
	{/if}
{/snippet}

{#snippet lanelabel(li: number)}
	<div class="flex min-w-0 items-start gap-2 pt-[14px]" style:grid-column="1" style:grid-row={laneRow(li)}><AppGlyph name={stages.lanes[li].app} size={20} class="shrink-0" /><span class="t-card-title text-fg" title={stages.lanes[li].app}>{stages.lanes[li].app}</span></div>
{/snippet}

{#snippet first(text: string)}
	{@const m = /^(\d+)( of .*)$/.exec(text)}
	{@const rel = stages.release ?? ''}
	{@const pick = canPick && !!rel && text.endsWith(' ' + rel)}
	{@const body = pick ? text.slice(0, -rel.length).trimEnd() : text}
	{@const bm = /^(\d+)( of .*)$/.exec(body)}
	{#if bm}<span class="stg-n text-fg">{bm[1]}</span><span class="stg-first text-fg-muted">{bm[2]}</span>{:else if m}<span class="stg-n text-fg">{m[1]}</span><span class="stg-first text-fg-muted">{m[2]}</span>{:else}<span class="stg-first text-fg-muted">{body}</span>{/if}{#if pick}<button type="button" class="stg-pick text-fg-muted" aria-expanded={pickOpen} aria-haspopup="true" aria-controls="stg-releases" aria-label="Release {rel}: pick another release in flight" onclick={() => (pickOpen = !pickOpen)} data-release-picker>{rel}<ChevronDownOutline class="h-3 w-3 shrink-0 transition-transform {pickOpen ? 'rotate-180' : ''}" aria-hidden="true" /></button>{/if}
{/snippet}
{#snippet parts(ps: Stages['rollup']['parts'])}{#each ps as part, i (part.text)}{#if i > 0}<span class="shrink-0 text-fg-disabled" aria-hidden="true">·</span>{/if}{#if i === 0}<span class="flex min-w-0 items-baseline gap-x-1 whitespace-nowrap">{@render first(part.text)}</span>{:else}<span class="{hueInk(part.ink === 'muted' ? 'subtle' : part.ink)} shrink-0" title={part.text}>{part.text}</span>{/if}{/each}{/snippet}

<Card {icon} {title} padded={false} class={className}>
	{#snippet rollup()}{#if rollupOverride}{@render rollupOverride()}{:else}<span class="stg-rollup t-card-rollup relative flex min-w-0 flex-nowrap items-baseline justify-end gap-x-1 whitespace-nowrap tabular-nums" bind:this={pickEl} data-stages-rollup><span class="stg-long flex min-w-0 items-baseline gap-x-1">{@render parts(stages.rollup.parts)}</span><span class="stg-short min-w-0 items-baseline gap-x-1" data-stages-rollup-narrow>{@render parts((stages.narrow ?? stages.rollup).parts)}</span>
		{#if pickOpen && rail}
			<!-- THE RELEASES IN FLIGHT (oldest first): a menu under the picker, on press only; a row is one link, `?release=<build>`; the titles wrap, never cut -->
			<div id="stg-releases" class="stg-menu" role="menu" aria-label="Releases in flight" data-release-picker-list>
				{#each rail as it (it.build)}
					{@const sel = it.build === stages.release}
					<a role="menuitem" href={railHref(it.build)} data-sveltekit-noscroll data-sveltekit-replacestate aria-current={sel ? 'true' : undefined} class="stg-mrow {sel ? 'bg-selected' : 'hover:bg-hover'}" data-release-row={it.build} data-release-selected={sel ? '' : undefined}>
						<span class="flex min-w-0 items-center gap-2"><span class="stg-msel" aria-hidden="true">{#if sel}<CheckOutline class="h-3.5 w-3.5 text-fg" />{/if}</span><span class="t-code-sm text-fg">{it.build}</span>{#if it.oldest}<span class="t-meta shrink-0 rounded border border-line px-1.5 text-fg-muted">oldest</span>{/if}<span class="ml-auto flex shrink-0 items-center gap-1.5">{#each it.tiers as t (t.tier)}<WaveMark mark={waveMark(t.sites.map((state) => ({ state })), t.tier)} />{/each}</span></span>
						{#if it.title || it.author}<span class="stg-mtitle t-meta flex min-w-0 items-start gap-2 text-fg-muted">{#if it.author}<Avatar name={it.author} src={avatarSrc(it.author)} size={16} class="shrink-0" />{/if}<span class="min-w-0 whitespace-normal">{it.title ?? ''}</span></span>{/if}
					</a>
				{/each}
				{#if release?.href}<div class="flex justify-end border-t border-line-subtle px-3 py-1.5"><a href={toHref(release.href)} class="nav-link t-ui-sm max-sm:min-h-11" data-release-change>View change<ChevronRightOutline class="h-3.5 w-3.5" aria-hidden="true" /></a></div>{/if}
			</div>
		{/if}
	</span>{/if}{/snippet}
	<div class="canvas-dots stg-canvas min-w-0" class:stg-h={horizontal} class:stg-compact={compact} bind:this={canvasEl} bind:clientWidth={w} style:min-height={fillH ? fillH + 'px' : !fill && height ? height + 'px' : undefined} style="--s: {s.toFixed(4)}" data-stages data-stages-form={horizontal ? 'graph' : 'list'}>
		{#if horizontal}
			<!-- tiles top-aligned, never stretched to the lane; the header rows and the tiles are placed on explicit tracks -->
			<div class="stg-graph grid w-full items-start" style="grid-template-columns: {gridCols};">
				{#each groups as g (g.tier)}
					{#if envTag}<div class="stg-hrow min-w-0 self-start" style="grid-column: {track(g.first)} / {track(g.last) + 1}; grid-row: 1;">{@render tierHead(g)}</div>{/if}
					{#if g.multi}{#each stages.columns as _, i (i)}{#if i >= g.first && i <= g.last}<div class="stg-wrow min-w-0 self-start" style="grid-column: {track(i)}; grid-row: 2;">{@render waveHead(i)}</div>{/if}{/each}{/if}
				{/each}
				{#each stages.lanes as lane, li (lane.app)}
					{#if multiApp}{@render lanelabel(li)}{/if}
					{#each lane.cells as _, ci (ci)}{@render tile(li, ci)}{/each}
				{/each}
			</div>
		{:else}
			<!-- THE STACKED LIST (the film's phone): each tier's chip over a hairline, "Wave N" in the text column, the tiles full width; the connector runs down the mark column between tiles, the held gate sits on it -->
			<div class="stg-list flex flex-col">
				{#each groups as g (g.tier)}
					<div class="stg-ltier flex flex-col">
						{#if !multiApp && gateAt(stages.lanes[0].cells, g.first)}{@render gate(colKey(g.first))}{/if}
						{#if envTag}{@render tierHead(g)}{/if}
						{#each stages.columns as _, i (i)}{#if i >= g.first && i <= g.last}
							<div class="stg-lstage" style="--up: {upOf(i === g.first, g.multi)}px">
								{#if g.multi}<div class="stg-lwave">{@render waveHead(i)}</div>{/if}
								{#if multiApp}
									<!-- one tile per stage: every app's places of this stage as rows, the app named on each -->
									<div class="stg-tile {stages.lanes.some((l) => l.cells[i]?.places.some((p) => p.live)) ? 'is-live' : ''} {stages.lanes.every((l) => (l.cells[i]?.places ?? []).every((p) => p.state === 'notreached')) ? 'stg-quiet' : ''}" data-stage-tile="*|{colKey(i)}">
										{#each stages.lanes as lane (lane.app)}{#each lane.cells[i]?.places ?? [] as p, pi (p.href)}
											{@render row(p, pi > 0 || lane !== stages.lanes.find((l) => l.cells[i]), true)}
										{/each}{/each}
									</div>
								{:else}
									{@render tile(0, i)}
								{/if}
							</div>
						{/if}{/each}
					</div>
				{/each}
			</div>
		{/if}
	</div>
</Card>

<style>
	/* the rollup never wraps (the header stays 47px in every state): never wider than the card minus icon, title and padding */
	.stg-rollup { max-width: calc(100cqw - 140px); }
	.stg-long, .stg-short { overflow-x: clip; overflow-y: visible; }
	.stg-short { display: none; gap: 4px; }
	@container (max-width: 559.98px) { .stg-long { display: none; } .stg-short { display: flex; } }
	.stg-n { font-weight: 600; }
	.stg-first { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
	/* the picker: the rollup's release name with a chevron, the rollup's own type; a 44px tall hit box past the text, the header keeps 47px */
	.stg-pick { position: relative; display: inline-flex; align-items: center; gap: 2px; margin: -2px -4px; padding: 2px 4px; border-radius: 4px; cursor: pointer; font: inherit; }
	.stg-pick::after { content: ''; position: absolute; inset: -12px -2px; }
	.stg-pick:hover, .stg-pick[aria-expanded='true'] { background: var(--k-hover); color: var(--k-fg); }
	.stg-pick:focus-visible { outline: 2px solid var(--focus-ring-color); outline-offset: 0; }
	/* the menu: a raised surface under the header's right edge; vertical rows only, so it never scrolls sideways */
	.stg-menu { position: absolute; top: calc(100% + 12px); right: -8px; z-index: 30; width: min(400px, calc(100vw - 48px)); max-height: min(60vh, 480px); overflow-y: auto; overflow-x: hidden; border: 1px solid var(--k-line); border-radius: 8px; background: var(--k-raised, var(--k-surface)); box-shadow: var(--k-shadow-overlay); white-space: normal; text-align: left; font-variant-numeric: normal; }
	.stg-mrow { display: flex; flex-direction: column; gap: 4px; min-height: 44px; padding: 8px 12px 8px 8px; border-bottom: 1px solid var(--k-line-subtle); }
	.stg-mrow:last-of-type { border-bottom: 0; }
	.stg-mrow:focus-visible { outline: 2px solid var(--focus-ring-color); outline-offset: -2px; }
	.stg-msel { display: inline-flex; width: 16px; flex: none; justify-content: center; }
	.stg-mtitle { padding-left: 24px; }

	/* THE CANVAS: the film's block centred on the dots, the dots to the viewport's bottom */
	.stg-canvas { display: flex; flex-direction: column; justify-content: center; padding: 16px; border-bottom-left-radius: 7px; border-bottom-right-radius: 7px; }
	.stg-canvas.stg-h { padding: calc(32px * var(--s)) calc(28px * var(--s)); }
	/* graph group: centred once the columns reach their cap (the film's block is centred on its canvas) */
	.stg-graph { justify-content: center; }
	.stg-compact { --rh: 76px; --rc: 38px; }
	/* Home (compact): no large text (Luka 2026-12-04); place names 14/600, state 12/500, wave labels 12/500, as the card rows */
	.stg-compact.stg-h .stg-name { font-size: 14px; line-height: 20px; letter-spacing: 0; }
	.stg-compact.stg-h .stg-l2 { font-size: 12px; line-height: 16px; margin-top: 2px; }
	.stg-compact .stg-wave { font-size: 12px; line-height: 16px; }
	/* Home (compact), film audit 2026-12-04: on-scale spacing (no scaled 15.2/10.4/12.8/22.4), radii 8 (no inner 7), and the live tile's
	   focus is the film's halo (a soft ring), not a blue outline; the Progress tab keeps its scaled film block */
	.stg-compact.stg-h { padding: 16px 24px; border-bottom-left-radius: 8px; border-bottom-right-radius: 8px; }
	.stg-compact .stg-hrow { margin-bottom: 12px; }
	.stg-compact .stg-wrow { margin-bottom: 8px; }
	.stg-compact.stg-h .stg-row { grid-template-columns: 20px minmax(0, 1fr); column-gap: 12px; min-height: 64px; padding: 8px 12px 8px 16px; }
	/* the connector and the gate meet the first row's mark centre (a 64px row: 32px down) */
	.stg-compact .stg-link::before, .stg-compact .stg-pass::before, .stg-compact .stg-entry { top: 31.25px; }
	.stg-compact.stg-h .stg-gate { top: 32px; }
	.stg-compact.stg-h .stg-mark { width: 20px; height: 20px; }
	.stg-compact.stg-h .stg-mark > :global(*) { transform: scale(1.25); }
	.stg-compact.stg-h .stg-l2 { margin-top: 4px; }
	.stg-compact .stg-tile > :global(a:first-of-type) { border-top-left-radius: 8px; border-top-right-radius: 8px; }
	.stg-compact .stg-tile > :global(a:last-child) { border-bottom-left-radius: 8px; border-bottom-right-radius: 8px; }
	.stg-compact .stg-tile.is-live { border-color: var(--k-line); box-shadow: 0 0 0 4px oklch(0.6 0.19 262 / 0.14), 0 0 16px -2px oklch(0.6 0.19 262 / 0.28); }
	.stg-hrow { margin-bottom: calc(26px * var(--s)); }
	.stg-wrow { margin-bottom: calc(22px * var(--s)); }
	.stg-chip { display: inline-flex; zoom: 1.35; }
	.stg-h .stg-chip { zoom: calc(1.35 * var(--s)); }
	.stg-hair { margin-left: 12px; }
	.stg-wave { display: block; font-size: 13px; line-height: 1.2; font-weight: 500; }

	/* TILES AND ROWS (the film: rx 10 -> the card radius 8; a 100px row; the mark's centre 30px in, the text 54px in) */
	.stg-tile { position: relative; border: 1px solid var(--k-line); border-radius: 8px; background: var(--k-surface); container-type: inline-size; }
	.stg-tile.is-live { border-color: var(--k-active-line); box-shadow: var(--k-glow-active); }
	/* a place the release has not reached: quieter, the ground's fill, a dashed hairline (style only: same box, same rows) */
	.stg-tile.stg-quiet { background: var(--k-ground); border-style: dashed; border-color: var(--k-line-strong); }
	.stg-row { display: grid; grid-template-columns: 16px minmax(0, 1fr); align-items: center; column-gap: 10px; min-height: 44px; padding: 6px 10px 6px 12px; }
	.stg-h .stg-row { grid-template-columns: calc(22px * var(--s)) minmax(0, 1fr); column-gap: calc(13px * var(--s)); min-height: calc(var(--rh, 100px) * var(--s)); padding: calc(10px * var(--s)) calc(12px * var(--s)) calc(10px * var(--s)) calc(19px * var(--s)); }
	.stg-row.stg-here { background: var(--k-hover); }
	.stg-mark { display: flex; width: 16px; height: 16px; align-items: center; justify-content: center; }
	.stg-h .stg-mark { width: calc(22px * var(--s)); height: calc(22px * var(--s)); }
	.stg-h .stg-mark > :global(*) { transform: scale(calc(1.375 * var(--s))); }
	.stg-name { font-size: 14px; line-height: 20px; font-weight: 600; overflow-wrap: anywhere; }
	.stg-l2 { font-size: 12px; line-height: 16px; font-weight: 500; overflow-wrap: anywhere; }
	.stg-h .stg-name { font-size: 14px; line-height: 1.25; }
	.stg-h .stg-l2 { font-size: 12px; line-height: 1.3; margin-top: calc(3px * var(--s)); }
	.stg-build { font-variant-numeric: tabular-nums; }
	.stg-tile > :global(a:first-of-type) { border-top-left-radius: 7px; border-top-right-radius: 7px; }
	.stg-tile > :global(a:last-child) { border-bottom-left-radius: 7px; border-bottom-right-radius: 7px; }
	/* the marks the film draws that StatusMark has no state for: the deployed tick disc (success tint, a 1.25px success ring, the tick) and the
	   small ring of a place not reached */
	.stg-ok circle { fill: var(--k-success-tint); stroke: var(--k-success-solid); stroke-width: 1.25; }
	.stg-ok path { fill: none; stroke: var(--k-success-fg); stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
	.stg-wait circle { fill: none; stroke: var(--k-fg-subtle); stroke-width: 1.5; }

	/* CONNECTORS: one 1.5px line at the first row's mark centre, from the previous tile across the gap; green out of a tile whose places
	   are all deployed; the release enters the first tile from the canvas's edge */
	.stg-tile.stg-link, .stg-tile { overflow: visible; }
	.stg-link::before, .stg-pass::before, .stg-entry { content: ''; position: absolute; top: calc(var(--rc, 50px) * var(--s) - 0.75px); height: 1.5px; background: var(--k-line-strong); }
	.stg-tile.stg-link::before { left: calc(-1 * var(--g) - 1px); width: var(--g); }
	.stg-tile.stg-ok-in::before { background: var(--k-success-solid); }
	.stg-ph { position: relative; }
	.stg-pass::before { left: calc(-1 * var(--g)); right: calc(-1 * var(--gr)); }
	.stg-entry { left: calc(-28px * var(--s) - 1px); width: calc(28px * var(--s)); }
	/* THE GATE: a surface disc on the connector into a held tier (the film's 36px node), the held mark at its centre (scaled StatusMark) */
	.stg-gate { position: absolute; z-index: 1; display: flex; align-items: center; justify-content: center; border: 1px solid var(--k-held-line); border-radius: 9999px; background: var(--k-surface); }
	.stg-gate-pulse::after { content: ''; position: absolute; inset: -1px; border-radius: 9999px; border: 1.5px solid var(--k-held-solid); opacity: 0; pointer-events: none; animation: stg-gate-ring 900ms ease-out 1 both; }
	@keyframes stg-gate-ring { from { opacity: 0.8; transform: scale(1); } to { opacity: 0; transform: scale(1.9); } }
	@media (prefers-reduced-motion: reduce) { .stg-gate-pulse::after { animation: none; } }
	.stg-h .stg-gate { width: calc(36px * var(--s)); height: calc(36px * var(--s)); top: calc(var(--rc, 50px) * var(--s)); left: calc(-1 * var(--g) / 2 - 1px); transform: translate(-50%, -50%); }
	.stg-h .stg-gate-m { transform: scale(calc(1.6 * var(--s))); display: flex; }

	/* THE STACKED LIST (phone, and any canvas too narrow for the graph at 0.65): the film's phone. Fixed rows: a 20px chip row, a 16px
	   wave row, 6px between, 24px between tiers (where the held gate sits); the connector runs up the mark column from each tile to the
	   one above it, behind the chip */
	.stg-list { gap: 24px; }
	.stg-ltier { position: relative; gap: 6px; }
	.stg-list :global(.stg-ch) { position: relative; z-index: 1; height: 20px; }
	.stg-list :global(.stg-chip) { zoom: 1; border-radius: 4px; background: var(--k-ground); }
	.stg-lstage { display: flex; flex-direction: column; gap: 4px; }
	.stg-lwave { height: 16px; padding-left: 38px; }
	.stg-lwave .stg-wave { font-size: 12px; line-height: 16px; }
	.stg-vlink::before { content: ''; position: absolute; left: 20px; top: calc(-1 * var(--up) - 1px); height: var(--up); width: 1.5px; background: var(--k-line-strong); }
	.stg-vlink.stg-ok-in::before { background: var(--k-success-solid); }
	.stg-list .stg-gate { left: 20.75px; top: -12px; width: 22px; height: 22px; transform: translate(-50%, -50%); }
	.stg-list .stg-row { padding-left: 13px; }
</style>
