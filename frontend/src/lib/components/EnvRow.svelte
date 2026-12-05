<svelte:options runes={true} />

<script lang="ts">
	/**
	 * THE ENVIRONMENT ROW: one app's (or one repo's) environment ORDER, drawn ONE way on every page. (r39 follow-up, owner 2026-11-08:
	 * "Environment boxes seem like they're not the same component across pages … I also don't like that they're stretched".)
	 *
	 * ROLE: dev -> test -> staging -> prod as filled neutral boxes joined by a hairline. Drawn by the rollout tab's header lane,
	 * the Apps tiles, the app page header, the Home Attention cards, the Home / Changes repo cards and the Changes Attention cards:
	 * PromotionLane, RepoCells and AskCells only MAP their data to `EnvCell`s; none draws a box of its own any more.
	 *
	 * ANATOMY (one box): [state mark] name [state word] [region] [fact | beads]. 6px radius, 1px transparent border, `t-ui-sm` name.
	 * A healthy box says only its name and its fact (the lag); the box that needs reading adds the mark and the word in the state's
	 * ink. Only `current` (the rollout tab, "you are here") takes the tier fill, its border and a bold name; everywhere else it is neutral.
	 *
	 * SIZE STEP (the only thing that differs): `L` 28px (the tab, a lead tile, a repo card), `M` 24px with a lighter fill (a tile,
	 * an ask). Same radius, same type, same bead, same connector.
	 *
	 * NEVER STRETCHED: a box is its content plus padding (with a small floor), left-aligned, joined to its neighbour by the connector
	 * that sits in the gap. The row wraps when it must; it never grows a box to fill the row, so a wide display shows the same
	 * boxes a narrow one does. Reference: the rollout tab's lane, which is where this anatomy was signed.
	 */
	import ChangeDot from '$lib/components/ChangeDot.svelte';
	import AppGlyph from '$lib/components/AppGlyph.svelte';
	import { type SiteState } from '$lib/components/SiteMark.svelte';
	import WaveMark from '$lib/components/WaveMark.svelte';
	import { waveMark, waveOptOf, nodeMark } from '$lib/view-models/wave-mark';
	import NodeMark from '$lib/components/NodeMark.svelte';
	import { page } from '$app/state';
	import EnvSitePicker from '$lib/components/EnvSitePicker.svelte';
	import { ServerOutline } from 'flowbite-svelte-icons';
	import type { Bead } from '$lib/view-models/bead';

	/**
	 * change-strip r1 (owner 2026-11-12: "using the environment progression mini boxes strip we already had. it just didn't have
	 * waves. it also had a shortcoming that on prod box we couldn't select exact site"). A PROGRESSION box (opt-in: `sites`) draws
	 * its sites inside itself after the name: one 16px mark per WAVE (per tier when it has none; strip-dots, owner 2026-11-12: plain dots, a pie when a wave's sites differ,
	 * see WaveMark / wave-mark.ts), sites in topology order (wave, leader, name). Never ordered by state, so a state change repaints a mark and moves nothing. One site: the box links to it. Several:
	 * the box is a button that opens the SITE PICKER (EnvSitePicker), every site a link to its own rollout.
	 */
	export type EnvSite = {
		key: string;
		name: string;
		/** null / 0 = the tier has no waves */
		wave: number | null;
		state: SiteState;
		/** a failed site whose checks are all OK again (it reads Failed, the mark's label says failed) */
		recovered?: boolean;
		/** the state word (picker row, title) */
		word: string;
		wordInk?: string;
		/** the second clause of the state ("3 builds behind", "1 of 2 steps"), t-meta muted after the word */
		detail?: string;
		/** the build the site runs now, mono */
		build?: string;
		/** the age, t-meta subtle */
		aside?: string;
		href?: string;
		/** the rollout this page is about (rollout overview): a ring round its mark, "This rollout" in the picker */
		here?: boolean;
	};
	/**
	 * ?opt=better (change page strip, round 2): a lane may also carry `href` (the label links there), `state` (the row's ONE state word + age, drawn in a
	 * column right after the last tier) and `fold` (the lane is a fold row: an icon, a text and a button that expands in place, no cells). Used only with `pairs={false}`.
	 */
	export type EnvLane = { key: string; label: string; app?: string; href?: string; state?: { word: string; age?: string }; fold?: { text: string; expanded: boolean; toggle: () => void; mix?: string }; cells: (EnvCell | null)[] };

	export type EnvCell = {
		key: string;
		label: string;
		/** a link box (the tab); tiles and cards are links themselves, so their boxes are not */
		href?: string;
		/** the rollout tab only: "this is the page's environment" */
		current?: boolean;
		title?: string;
		/** `getEnvironmentThemeStyle(theme)` for the tab's current fill */
		style?: string;
		mark?: { state: 'failed' | 'stuck' | 'held' | 'deploying' | 'checking' | 'approval' | 'approval-yours' | 'rolledBack' | 'paused'; recovered?: boolean };
		word?: string;
		/**
		 * NOTHING MOVES AS STATE CHANGES (owner 2026-11-12, "the boxes change width when 'Deploying' appears"): every word this box can ever
		 * say. They are drawn invisibly under the real word in one grid cell, so the slot is always as wide as the widest of them and the
		 * state word (and the mark that goes with it) appearing or going changes no box's width. A box without it is its content, as before.
		 */
		wordSlot?: string[];
		/** the state-words `compact` form ("Waiting" for "Needs your approval"), printed instead of `word` below 380px */
		wordShort?: string;
		/** ink class for the word (state ink) */
		wordInk?: string;
		region?: string;
		/** the lag ("2 behind") or a detail ("1 of 3 regions"): trailing, subtle, tabular */
		fact?: string;
		/** `lag` words may be shortened by lagFit; a `detail` never is */
		factKind?: 'lag' | 'detail';
		beads?: Bead[];
		/** the name reads in full ink (the cell the ask is about) */
		hot?: boolean;
		/** a line UNDER the box (12px subtle): who leads a wave and who follows ("eu-west" bold, then " leads · 2 follow"). Draws on /envs/<name> only. */
		hang?: { lead?: string; text: string };
		/** change-strip r1: the tier's sites (a progression box). Set it on every cell of a row, or on none. */
		sites?: EnvSite[];
		/** app page `?opt=film` (Luka 2026-12-04: "one mark per place family with a count, never 3 dots standing for 5 or 9 places"): a sites box
		 *  draws its places as ONE mark per state family (the same states the ledger draws for those places) with the family's count, instead of
		 *  one mark per wave. The count shows only when the box holds more than one place. Unset everywhere else.
		 *  Every family draws ONE small 6px WaveMark dot (Luka 2026-12-04 13:27: no glyph badges in env pills; supersedes the LedgerMark glyphs of AD r4). */
		tally?: { state: SiteState; recovered?: boolean; count: number }[];
	};

	let {
		cells = [],
		lanes = undefined,
		pairs = true,
		join = undefined,
		lane = 'row',
		size = 'L',
		variant = undefined,
		class: className = ''
	}: {
		cells?: EnvCell[];
		/** several apps (a change shipping 4 apps): one row per app on a shared grid, so a tier's boxes line up in one column */
		lanes?: EnvLane[];
		/** `false` (?opt=better): ONE column of rows, never two lanes per row (the >= 900px pairs mode is off), with the lane's name, state word and folds (EnvLane `href` / `state` / `fold`); below 640px a row is two lines (name + state, then its boxes) on the same shared tier columns */
		pairs?: boolean;
		/** with `pairs={false}`: the FIXED width in px of the hairline join between consecutive tier boxes (a tier starts at one x on every row) */
		join?: number;
		/** the row's key for data-stage-* hooks (single row) */
		lane?: string;
		size?: 'L' | 'M';
		/** exp/overview-film (the rollout Overview's strip only): the hero film's look; unset everywhere else */
		variant?: 'film';
		class?: string;
	} = $props();

	/** ?opt=wavemark | wavedots | wavebar (Luka 2026-12-04): a multi-site box draws ONE mark object instead of a pie per wave (wave-mark.ts) */
	const waveOpt = $derived(waveOptOf(page?.url?.searchParams));
	let openKey = $state<string | null>(null);
	let anchors = $state<Record<string, HTMLElement | undefined>>({});
	const cols = $derived(lanes ? Math.max(0, ...lanes.map((l) => l.cells.length)) : 0);
	const wavesOf = (ss: EnvSite[]) => {
		const out: EnvSite[][] = [];
		for (const x of ss) {
			const g = out[out.length - 1];
			if (g && (g[0].wave ?? 0) === (x.wave ?? 0)) g.push(x);
			else out.push([x]);
		}
		return out;
	};
	const siteLine = (x: EnvSite, multi: boolean) => [multi && x.wave ? 'wave ' + x.wave : '', x.name + ': ' + x.word, x.detail ?? '', x.build ?? '', x.aside ?? ''].filter(Boolean).join(' · ');
	const siteTitle = (c: EnvCell) => c.title ?? [c.label, ...(c.sites ?? []).map((x) => siteLine(x, wavesOf(c.sites ?? []).length > 1))].join('\n');
	const pickerSub = (ss: EnvSite[]) => {
		const w = wavesOf(ss).length;
		return [ss.length + ' sites', w > 1 ? w + ' waves' : ''].filter(Boolean).join(' · ');
	};
</script>

{#snippet wordOf(c: EnvCell)}
	{#if c.wordSlot?.length}
		<span class="env-word-slot" data-env-word-slot>
			{#each c.wordSlot as g (g)}<span class="env-word-ghost t-ui-sm" aria-hidden="true">{g}</span>{/each}
			{#if c.word}{@render wordText(c)}{/if}
		</span>
	{:else if c.word}
		{@render wordText(c)}
	{/if}
{/snippet}

{#snippet wordText(c: EnvCell)}
	<span class="env-word t-ui-sm {c.wordInk ?? 'text-fg-muted'}" data-word-short={c.wordShort ?? undefined}>{#if c.wordShort}<span class="env-word-full">{c.word}</span><span class="env-word-short">{c.wordShort}</span>{:else}{c.word}{/if}</span>
{/snippet}

{#snippet phrase(count: string, word: string, ink: string | undefined)}
	<!-- AD r3: the state word leads in its own case ("Failing"), as every other box's word does, then the quiet count ("1 of 6") -->
	<span class="env-phrase" data-env-phrase><span class="env-word t-ui-sm {ink ?? 'text-fg-muted'}">{word}</span><span class="t-card-rollup tabular-nums text-fg-subtle" data-env-count>{count}</span></span>
{/snippet}

{#snippet sitesOf(c: EnvCell, lk: string)}
	{@const ss = c.sites ?? []}
	{#if c.tally}
	<!-- Luka 2026-12-04 13:27 (binding, exp/wavemark merge): no glyph badges in env pills; each family is the 6px WaveMark dot -->
	<span class="env-sites" class:env-sites--tally={!!c.tally} data-env-sites>
		{#if c.tally}
			{@const many = (c.sites?.length ?? 0) > 1}
			<!-- app page ?opt=film r5 nit: the word sits right after its family ("● 4 Healthy ◎ 1", no gap before the next family); the width the
			     widest word would take is held by an invisible copy of the same row stacked in the same grid cell, so the box keeps one width
			     whatever its word and the slack sits at the box's end, not between the word and the next mark -->
			<span class="env-tally-stack">
				<span class="env-tally-row">
					{#each c.tally as f, fi (fi)}
						<span class="env-tally" data-env-tally={f.state} data-env-tally-count={f.count}><span class="env-site"><WaveMark mark={waveMark([{ state: f.state, recovered: f.recovered }], c.label)} /></span>{#if many}<span class="env-tally-n t-ui-sm tabular-nums text-fg-muted">{f.count}</span>{/if}{#if fi === 0 && c.word}{@render wordText(c)}{/if}</span>
					{/each}
				</span>
				{#if c.wordSlot?.length}
					<span class="env-tally-row env-tally-ghost" aria-hidden="true">
						{#each c.tally as f, fi (fi)}
							<span class="env-tally"><span class="env-site"></span>{#if many}<span class="env-tally-n t-ui-sm tabular-nums">{f.count}</span>{/if}{#if fi === 0}<span class="env-word-slot">{#each c.wordSlot as g (g)}<span class="env-word-ghost t-ui-sm">{g}</span>{/each}</span>{/if}</span>
						{/each}
					</span>
				{/if}
			</span>
		{/if}
	</span>
	{:else if waveOpt && (ss.length > 1 || (waveOpt === 'wavemark' && ss.length === 1))}
		<!-- ?opt=wavemark | wavedots | wavebar: ONE mark object for the node (NodeMark), never a pie per wave -->
		<span class="env-sites" data-env-sites data-wave-opt={waveOpt}><NodeMark sites={ss} opt={waveOpt} label={c.label} stageRow="{lk}|{c.key}" /></span>
	{:else}
	<span class="env-sites" data-env-sites>
		{#each wavesOf(c.sites ?? []) as g, gi (gi)}
			{@const w = g[0].wave}
			<span class="env-site" class:env-site--here={g.some((x) => x.here)} class:env-site--here-ring={g.some((x) => x.here) && waveMark(g).slices.some((x) => x.kind === 'recovered')} data-stage-row="{lk}|{c.key}|{w ? 'wave' + w : 'tier'}" data-stage-state={waveMark(g).slices.map((x) => x.kind).join('+')}><WaveMark mark={waveMark(g, w ? 'Wave ' + w : c.label)} /></span>
		{/each}
	</span>
	{/if}
{/snippet}

{#snippet boxOf(c: EnvCell, lk: string)}
	{@const ss = c.sites ?? []}
	{@const pk = `${lk}|${c.key}`}
	{@const many = ss.length > 1}
	{@const link = c.href ?? (ss.length === 1 ? ss[0].href : undefined)}
	{#if ss.length}
		<svelte:element
			this={many ? 'button' : link ? 'a' : 'div'}
			type={many ? 'button' : undefined}
			href={many ? undefined : link}
			bind:this={anchors[pk]}
			class="env-box env-box--sites environment-theme-scope"
			class:env-box--current={c.current}
			class:env-box--link={many || !!link}
			style={c.style}
			title={siteTitle(c)}
			aria-label={many ? `${c.label}: ${ss.length} sites, pick one` : undefined}
			aria-haspopup={many ? 'dialog' : undefined}
			aria-expanded={many ? openKey === pk : undefined}
			aria-controls={many ? `sp-${pk}` : undefined}
			aria-current={c.current && !many ? 'page' : undefined}
			onclick={many ? () => (openKey = openKey === pk ? null : pk) : undefined}
			data-env-box
			data-stage-tile={pk}
			data-current={c.current ? '' : undefined}
		>
			<span class="env-name t-ui-sm {c.hot || c.current ? 'text-fg' : 'text-fg-muted'}">{c.label}</span>
			{@render sitesOf(c, lk)}
			{#if c.tally}
			{:else if waveOpt === 'wavemark' && many}
				{@const nm = nodeMark(ss)!}
				{@const noun = c.word ?? ''}
				<!-- ?opt=wavemark (AD r1, r3): sites that differ read "Failing 1 of 6": the state word in the strip's own case, then the quiet count, so the
				     number always says what it counts and every box leads with a capitalised word. Sites that agree read the word alone ("Deployed"). The slot is the widest
				     of the box's words and THIS phrase, so a calm box keeps its old width and a mixed box carries no reserved tail. A phone keeps
				     the phrase (only the bare word drops there, as on every sites box). -->
				<span class="env-word-slot" data-env-word-slot>
					{#each c.wordSlot ?? [] as g (g)}<span class="env-word-ghost t-ui-sm" aria-hidden="true">{g}</span>{/each}
					{#if nm.countText}{@render phrase(nm.countText, noun, c.wordInk)}{:else if c.word}{@render wordText(c)}{/if}
				</span>
				{#if nm.countText}<span class="env-count-phone" aria-hidden="true">{@render phrase(nm.countText, noun, c.wordInk)}</span>{/if}
			{:else}
				{@render wordOf(c)}
			{/if}
			{#if c.fact}<span class="env-fact {c.factKind === 'detail' ? 'env-detail' : 'env-lag'} t-meta tabular-nums text-fg-subtle">{c.fact}</span>{/if}
		</svelte:element>
		{#if many}<EnvSitePicker ledgerMarks={!!c.tally} sites={ss} title={c.label} sub={pickerSub(ss)} anchor={anchors[pk]} id="sp-{pk}" bind:open={() => openKey === pk, (v) => (openKey = v ? pk : openKey === pk ? null : openKey)} />{/if}
	{:else}
		<svelte:element
			this={c.href ? 'a' : 'div'}
			href={c.href}
			class="env-box environment-theme-scope"
			class:env-box--current={c.current}
			class:env-box--link={!!c.href}
			style={c.style}
			title={c.title}
			data-env-box
			data-current={c.current ? '' : undefined}
		>
			{#if c.mark}<span class="env-mk"><WaveMark mark={waveMark([{ state: c.mark.state, recovered: c.mark.recovered }], c.label)} /></span>{:else if c.wordSlot?.length}<span class="env-mk" aria-hidden="true"></span>{/if}
			<span class="env-name t-ui-sm {c.hot ? 'text-fg' : 'text-fg-muted'}">{c.label}</span>
			{@render wordOf(c)}
			{#if c.region}<span class="env-region t-meta text-fg-subtle">{c.region}</span>{/if}
			{#if c.beads?.length}
				<span class="pointer-events-auto flex min-w-0 items-center gap-1 pl-1">{#each c.beads as b, bi (b.state + b.refs.join() + b.count + '#' + bi)}<ChangeDot bead={b} />{/each}</span>
			{:else if c.fact}
				<span class="env-fact {c.factKind === 'detail' ? 'env-detail' : 'env-lag'} t-meta tabular-nums text-fg-subtle">{c.fact}</span>
			{/if}
		</svelte:element>
	{/if}
{/snippet}

<div class="env-cq min-w-0 {className}" data-env-row data-size={size}>
	{#if lanes}
		<!-- AD strip r1 (4): two lanes per row once two lane widths fit (container query), columns still aligned; each item carries its
		     two-up grid position as custom properties, one-up is plain auto-placement -->
		<div class="env-row env-row--{size.toLowerCase()} env-grid" class:env-grid--pairs={pairs && lanes.length > 1} class:env-grid--rows={!pairs} style="--env-cols: {cols}{!pairs && join != null ? `; --env-join: ${join}px` : ''}" data-env-join={!pairs && join != null ? join : undefined}>
			{#each lanes as l, li (l.key)}
				{@const base = pairs ? (li % 2) * (cols + 2) : 0}
				{@const row = pairs ? Math.floor(li / 2) + 1 : li + 1}
				{#if !pairs}
					<div class="env-lane-head" class:env-lane-head--fold={!!l.fold} style="--r2: {row}">
						{#if l.fold}
							<button type="button" class="env-fold t-ui text-fg" onclick={l.fold.toggle} aria-expanded={l.fold.expanded} data-where-more data-where-fold={l.key}>
								<span class="env-fold-icon" aria-hidden="true"><ServerOutline class="h-4 w-4" /></span>
								<span class="env-fold-text">{l.fold.text}</span>
							</button>
						{:else}
							{#if l.app}
								<a href={l.href} class="env-lane-label env-lane-label--link" title={l.label} data-env-lane={l.key} data-where-name><AppGlyph name={l.app} size={20} /><span class="env-lane-name t-ui text-fg">{l.label}</span></a>
							{:else}
								<span class="env-lane-label" data-env-lane={l.key}></span>
							{/if}
							{#if l.state}<span class="env-lane-state" data-env-state={l.key}><span class="t-ui-sm text-fg-muted" data-env-state-word>{l.state.word}</span>{#if l.state.age}<span class="t-meta tabular-nums text-fg-subtle ml-1" data-env-state-age>{l.state.age}</span>{/if}</span>{/if}
						{/if}
					</div>
				{:else}
				<div class="env-lane-label" title={l.label} data-env-lane={l.key} style="--c2: {base + 1}; --r2: {row}">
					{#if l.app}<AppGlyph name={l.app} size={20} />{/if}
					<span class="env-lane-name t-ui-sm text-fg-muted">{l.label}</span>
				</div>
				{/if}
				{#each l.cells as c, i (i)}
					{#if c}
						<div class="env-cell env-cell--lane" class:env-cell--join={i > 0 && !!l.cells[i - 1]} class:env-cell--after={i > 0} data-tier={c.key} data-stage-col="{l.key}|{c.key}" style="--c2: {base + 2 + i}; --r2: {row}; --pc: {(i % 2) + 1}; --pr: {Math.floor(i / 2)}">{@render boxOf(c, l.key)}</div>
					{:else}
						<div class="env-cell env-cell--empty" aria-hidden="true" style="--c2: {base + 2 + i}; --r2: {row}"></div>
					{/if}
				{/each}
			{/each}
		</div>
	{:else}
		<div class="env-row env-row--{size.toLowerCase()}" class:env-row--film={variant === 'film'}>
			{#each cells as c (c.key)}
				<div class="env-cell env-cell--flow" class:env-cell--hang={!!c.hang} data-tier={c.key} data-stage-col={c.sites ? `${lane}|${c.key}` : undefined}>
					{@render boxOf(c, lane)}
					{#if c.hang}<span class="env-hang t-meta text-fg-subtle">{#if c.hang.lead}<b class="font-medium text-fg-muted">{c.hang.lead}</b>{/if}{c.hang.text}</span>{/if}
				</div>
			{/each}
		</div>
	{/if}
</div>

<style>
	.env-cq {
		container-type: inline-size;
		width: 100%;
	}
	.env-row {
		--env-h: 28px;
		--env-pad: 8px;
		--env-gap: 12px;
		--env-min: 72px;
		--env-fill: var(--k-subtle);
		display: flex;
		flex-wrap: wrap;
		align-items: flex-start;
		justify-content: flex-start;
		gap: 8px var(--env-gap);
		min-width: 0;
	}
	:global(.dark) .env-row--l {
		--env-fill: color-mix(in srgb, var(--k-subtle) 80%, var(--k-surface));
	}
	/* M: one fill step lighter (a tile sits on a card; owner 2026-11-08) */
	.env-row--m {
		--env-h: 24px;
		--env-pad: 6px;
		--env-gap: 8px;
		--env-min: 64px;
		--env-fill: color-mix(in srgb, var(--k-subtle) 55%, var(--k-surface));
		row-gap: 6px;
	}
	:global(.dark) .env-row--m {
		--env-fill: color-mix(in srgb, var(--k-subtle) 50%, var(--k-surface));
	}
	.env-cell {
		position: relative;
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 4px;
		flex: 0 0 auto;
		min-width: 0;
		max-width: 100%;
	}
	.env-hang { min-width: 0; max-width: 100%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; line-height: 16px; }
	/* the connector lives in the gap, drawn by the cell after it, so it can never cross a box */
	.env-cell--flow + .env-cell--flow::before {
		content: '';
		position: absolute;
		top: calc(var(--env-h) / 2);
		right: 100%;
		width: var(--env-gap);
		height: 1px;
		background-color: var(--k-line);
	}
	@container (max-width: 559.98px) {
		.env-cell--flow + .env-cell--flow::before { display: none; }
		.env-region { display: none; }
	}
	/* PHONE (2026-11-10, landing found "prod" wrapping alone onto its own line at 350-390): the ORDER is the statement, so below 380px the
	   boxes keep name + state mark + state word and drop the trailing facts (lag, "k of N regions"; both stay in the box's title and on
	   the page's own rows), lose their 72px floor and pull the gaps in. The row wraps only when the names and words alone do not fit. */
	@container (max-width: 379.98px) {
		.env-row { --env-min: 0px; --env-gap: 6px; column-gap: 6px; }
		.env-row--l { --env-pad: 6px; }
		.env-fact { display: none; }
		.env-word-full { display: none; }
	}
	.env-word-short { display: none; }
	@container (max-width: 379.98px) { .env-word-short { display: inline; } }
	/* a 269px tile (a 350px phone) cannot hold three boxes AND a word: the mark carries the state, the tile's own sentence names it */
	/* four boxes with words do not fit 330px either (a 309px tile at 390, a 303px lane at 350) */
	@container (max-width: 330px) {
		.env-row:has(.env-cell:nth-child(4)) .env-word,
		.env-row:has(.env-cell:nth-child(4)) .env-word-slot { display: none; }
	}
	@container (max-width: 300px) {
		.env-word,
		.env-word-slot { display: none; }
	}
	.env-box {
		position: relative;
		z-index: 1;
		display: flex;
		align-items: center;
		gap: calc(var(--env-pad) - 2px);
		box-sizing: border-box;
		min-width: var(--env-min);
		max-width: 100%;
		height: var(--env-h);
		padding: 0 var(--env-pad);
		border: 1px solid transparent;
		border-radius: 6px;
		background-color: var(--env-fill);
		white-space: nowrap;
		transition:
			border-color var(--k-dur) var(--ease-out),
			background-color var(--k-dur) var(--ease-out);
	}
	a.env-box:not(.env-box--current):hover {
		background-color: var(--k-hover);
	}
	.env-mk {
		display: inline-flex;
		flex: none;
		height: 16px;
		align-items: center;
	}
	.env-name {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.env-word,
	.env-word-slot,
	.env-region,
	.env-fact {
		flex: none;
	}
	/* the reserved word slot: the real word and every word it could be, stacked in ONE grid cell, so the cell is the widest of them */
	.env-word-slot {
		display: inline-grid;
		align-items: center;
		justify-items: start;
	}
	.env-word-slot > * {
		grid-area: 1 / 1;
	}
	.env-word-ghost {
		visibility: hidden;
		height: 0;
		overflow: hidden;
		pointer-events: none;
	}
	.env-mk:empty {
		width: 16px;
	}
	/* "you are here" (the rollout tab only): the tier fill, its border, a bold name in full ink */
	.env-box--current {
		background-color: var(--rollout-theme-surface, var(--k-surface));
		border-color: var(--rollout-theme-border, var(--k-line-strong));
	}
	:global(.dark) .env-box--current {
		background-color: color-mix(in srgb, var(--rollout-theme-dark-surface, transparent) 75%, transparent);
		border-color: var(--rollout-theme-dark-border, var(--k-line-strong));
	}
	.env-box--current .env-name {
		color: var(--k-fg);
		font-weight: 600;
	}
	.env-box--current .env-region {
		color: var(--k-fg);
	}
	/* change-strip r1: the progression box's sites, the lanes grid, the phone hit area */
	.env-sites {
		display: inline-flex;
		flex: none;
		align-items: center;
		gap: 2px;
		margin-left: 2px;
	}
	.env-site {
		display: inline-flex;
		width: 16px;
		height: 16px;
		align-items: center;
		justify-content: center;
		border-radius: 9999px;
	}
	.env-site--here {
		box-shadow: 0 0 0 1px var(--k-fg-muted);
	}
	/* app page ?opt=film: a family's mark and its count sit together (4px), families 8px apart */
	.env-tally-stack {
		display: inline-grid;
		justify-items: start;
	}
	.env-tally-row {
		grid-area: 1 / 1;
		display: inline-flex;
		align-items: center;
		gap: 8px;
	}
	.env-tally-ghost {
		visibility: hidden;
		height: 0;
		overflow: hidden;
		pointer-events: none;
	}
	.env-tally {
		display: inline-flex;
		align-items: center;
		gap: 4px;
	}
	/* the box's word stands with the family it names (the biggest): "● 4 Healthy  ● 1", never "● 4 ● 1 Healthy" */
	.env-tally > :global(.env-word),
	.env-tally > .env-word-slot {
		margin-left: 2px;
	}
	/* "here" round a mark that is itself a ring (recovered): any second ring reads as a target or a radio button, so the mark stands alone and the current box's own border (.env-box--current) carries "here" */
	.env-site--here.env-site--here-ring {
		box-shadow: none;
	}
	button.env-box {
		font: inherit;
		cursor: pointer;
	}
	button.env-box:not(.env-box--current):hover,
	button.env-box[aria-expanded='true']:not(.env-box--current) {
		background-color: var(--k-hover);
	}
	/* ?opt=wavemark | wavedots | wavebar (Luka 2026-12-04, one mark per node) */
	.env-phrase {
		display: inline-flex;
		align-items: baseline;
		gap: 4px;
		white-space: nowrap;
	}
	.env-count-phone {
		display: none;
		flex: none;
	}
	@container (max-width: 379.98px) {
		.env-count-phone { display: inline-flex; }
		.env-box--sites .env-count-phone .env-word { display: inline; }
	}
	/* AD r3 (360 phone, "Rolled back 10 of 12" wrapped prod onto a second line). Round 3 review: dropping the count there made "prod · Rolled back"
	   overstate the tier (10 of 12), so the count stays and the strip takes one more density step below 340px instead: 4px pads and gaps. */
	@container (max-width: 339.98px) {
		.env-row { --env-gap: 4px; column-gap: 4px; }
		.env-row--l { --env-pad: 4px; }
	}
	/* "here" is drawn by NodeMark's own ring; the film strip carries it on the raised box instead */
	.env-row--film :global(.nm-here) {
		box-shadow: none;
	}
	/* AD strip r1 (2): "here" is the fill and the ring, never a weight: a bold name widened the box 3px and moved the next one across tabs */
	.env-box--sites.env-box--current .env-name {
		font-weight: 500;
	}
	/* AD strip r1 (6): a sites box is its content (marks are the content), no floor that leaves a lopsided right inset */
	.env-box--sites {
		--env-min: 0px;
	}
	/* AD strip r1 (3): in light the fill is 1.04:1 on the page; the box takes an edge (GitHub's / Vercel's environment chips carry one) */
	:global(html:not(.dark)) .env-box--sites:not(.env-box--current) {
		border-color: var(--k-line);
	}
	.env-box--sites:focus-visible {
		outline: 2px solid var(--k-focus, var(--k-line-strong));
		outline-offset: 1px;
	}
	/* exp/overview-film: the hero film's strip. Boxes sit on their fill with no edge, joined by a longer hairline; the box this page is about is
	   raised (surface, a strong neutral edge, a 1px shadow) and keeps its state dot: no ring round the mark, no tier tint, never faint. */
	.env-row--film {
		--env-gap: 32px;
	}
	:global(html:not(.dark)) .env-row--film .env-box--sites:not(.env-box--current) {
		border-color: transparent;
	}
	.env-row--film .env-box--current,
	:global(.dark) .env-row--film .env-box--current {
		background-color: var(--k-surface);
		border-color: var(--k-line-strong);
		box-shadow: 0 1px 2px color-mix(in oklab, var(--k-fg) 8%, transparent);
	}
	.env-row--film .env-site--here {
		box-shadow: none;
	}
	/* exp/overview-film-deps r3 (landing thread 2026-11-29): healthy is the film's small green dot (film5.js mark 'dot': r 3 in the
	   16px slot, fill --f-ok = --k-success-solid), not WaveMark's 10px disc. Only on a box whose every mark is done (dev, staging
	   "Deployed"); a box that is still moving (prod Deploying beside a done wave) keeps its marks as they are (R3-AD1-1). */
	/* (Luka 2026-12-04 13:27) every WaveMark state is now the 7px dot, so the all-healthy shrink is gone */
	.env-row--film .env-box--current .env-name {
		color: var(--k-fg);
	}
	.env-grid {
		display: grid;
		grid-template-columns: auto repeat(var(--env-cols), max-content);
		column-gap: var(--env-gap);
		row-gap: 8px;
		align-items: center;
	}
	/* a lane's boxes fill their column (the column is the tier: one width down the lanes), so EnvRow's connector spans the gap unchanged */
	.env-cell--lane {
		align-items: stretch;
	}
	.env-cell--lane > :global(.env-box) {
		width: 100%;
	}
	.env-cell--join::before {
		content: '';
		position: absolute;
		top: calc(var(--env-h) / 2);
		right: 100%;
		width: var(--env-gap);
		height: 1px;
		background-color: var(--k-line);
	}
	@container (min-width: 900px) {
		.env-grid--pairs {
			grid-template-columns: auto repeat(var(--env-cols), max-content) 24px auto repeat(var(--env-cols), max-content);
		}
		.env-grid--pairs > * {
			grid-column: var(--c2);
			grid-row: var(--r2);
		}
	}
	/* ?opt=better: ONE column of rows on shared tier columns. Columns: name | tiers | state word. The join is a FIXED width (--env-join) carried by every tier box
	   after the first (margin-left), drawn as a hairline only where the previous tier exists, so a tier starts at one x on every row. */
	.env-grid--rows {
		grid-template-columns: auto repeat(var(--env-cols), max-content) fit-content(200px);
		column-gap: 0;
		row-gap: 12px;
	}
	.env-grid--rows .env-lane-head { display: contents; }
	.env-grid--rows .env-lane-label { grid-column: 1; grid-row: var(--r2); max-width: none; padding-right: 12px; white-space: nowrap; }
	/* a single app has no name: its empty label column adds no inset, so the first pill starts at the title's x (round-2 gate: it sat 12px in) */
	.env-grid--rows .env-lane-label:empty { padding-right: 0; }
	.env-grid--rows .env-lane-label--link { position: relative; text-decoration: none; }
	.env-grid--rows .env-lane-label--link:hover .env-lane-name { text-decoration: underline; }
	.env-grid--rows .env-lane-label--link::before { content: ''; position: absolute; inset: -8px 0; }
	.env-grid--rows .env-lane-state { grid-column: calc(var(--env-cols) + 2); grid-row: var(--r2); height: var(--env-h); display: inline-flex; align-items: center; gap: 0; padding-left: 16px; white-space: nowrap; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
	.env-grid--rows .env-cell--lane { grid-column: var(--c2); grid-row: var(--r2); }
	.env-grid--rows .env-cell--empty { grid-column: var(--c2); grid-row: var(--r2); }
	.env-grid--rows .env-cell--after { margin-left: var(--env-join, 40px); }
	.env-grid--rows .env-cell--join::before { width: var(--env-join, 40px); }
	.env-grid--rows .env-fold { grid-column: 1 / -1; grid-row: var(--r2); display: inline-flex; align-items: center; gap: 12px; height: var(--env-h); min-width: 0; text-align: left; }
	.env-grid--rows .env-lane-head--fold { display: contents; }
	.env-grid--rows .env-fold-icon { display: inline-flex; width: 20px; justify-content: center; color: var(--k-fg-muted); }
	.env-grid--rows .env-fold:hover .env-fold-text { text-decoration: underline; }
	.env-grid--rows .env-fold { position: relative; justify-self: start; }
	.env-grid--rows .env-fold::before { content: ''; position: absolute; inset: -8px -8px; }
	@container (max-width: 639.98px) {
		/* a phone: line 1 = name (wraps, never cut) + state word right; line 2 = the boxes, on the SAME shared tier columns for every row, no joins */
		.env-grid--rows { grid-template-columns: repeat(var(--env-cols), max-content); column-gap: 8px; row-gap: 4px; }
		.env-grid--rows .env-lane-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; grid-column: 1 / -1; grid-row: calc(var(--r2) * 2 - 1); margin-top: 12px; min-width: 0; }
		.env-grid--rows .env-lane-head:first-child { margin-top: 0; }
		.env-grid--rows .env-lane-head--fold { display: block; grid-row: calc(var(--r2) * 2 - 1) / span 2; }
		.env-grid--rows .env-lane-head--fold .env-fold { grid-column: auto; min-height: 44px; }
		.env-grid--rows .env-lane-label { flex: 1 1 auto; min-width: 0; white-space: normal; padding-right: 0; display: flex; align-items: flex-start; min-height: 20px; }
		.env-grid--rows .env-lane-name { overflow: visible; text-overflow: clip; white-space: normal; overflow-wrap: anywhere; }
		.env-grid--rows .env-lane-label:empty { display: none; }
		.env-grid--rows .env-lane-state { flex: none; padding-left: 0; height: auto; grid-column: auto; }
		.env-grid--rows .env-cell--lane, .env-grid--rows .env-cell--empty { grid-column: calc(var(--c2) - 1); grid-row: calc(var(--r2) * 2); }
		.env-grid--rows .env-cell--join::before { display: none; }
		.env-grid--rows .env-cell--after { margin-left: 0; }
	}
	/* ?opt=better, a narrow phone strip (film round 2b): the word is inside every pill, so three tiers no longer fit one 358px line. A lane's
	   pills wrap to a SECOND line on two SHARED columns (tier i sits in column i%2+1, line floor(i/2)): every row of the strip still puts a tier at
	   one x, and a fit-in-one-line strip (a wider phone, a tablet) is untouched. A lane is three grid rows: name, line 1, line 2 (an empty one is 0px). */
	@container (max-width: 519.98px) {
		.env-grid.env-grid--rows { grid-template-columns: repeat(2, max-content); row-gap: 0; }
		.env-grid--rows .env-lane-head { grid-row: calc(var(--r2) * 3 - 2); margin-bottom: 4px; }
		.env-grid--rows .env-lane-head:has(.env-lane-label:empty) { margin-bottom: 0; }
		.env-grid--rows .env-lane-head--fold { grid-row: calc(var(--r2) * 3 - 2) / span 3; margin-bottom: 0; }
		.env-grid--rows .env-cell--lane, .env-grid--rows .env-cell--empty { grid-column: var(--pc); grid-row: calc(var(--r2) * 3 - 1 + var(--pr)); margin-top: calc(var(--pr) * 4px); }
	}
	.env-lane-label {
		display: flex;
		min-width: 0;
		max-width: 11rem;
		height: var(--env-h);
		align-items: center;
		gap: 8px;
		padding-right: 4px;
		white-space: nowrap;
	}
	.env-lane-name {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	@container (max-width: 559.98px) {
		.env-grid { row-gap: 16px; }
		.env-cell--join::before { display: none; }
	}
	/* a phone: a sites box drops its word (its marks carry the state, the picker says it), so the order stays on one line */
	@container (max-width: 379.98px) {
		.env-box--sites .env-word,
		.env-box--sites .env-word-slot { display: none; }
	}
	/* ?opt=better (film round 2b): the word is INSIDE every pill, always, on a phone too (the hide rules above are for the tiles and cards; this strip is the film's) */
	.env-row.env-grid--rows .env-box--sites .env-word-slot { display: inline-grid; }
	.env-row.env-grid--rows .env-box--sites .env-word-ghost + .env-word,
	.env-row.env-grid--rows .env-box--sites .env-word { display: inline; }
	@media (max-width: 639.98px) {
		.env-box--sites.env-box--link::after {
			content: '';
			position: absolute;
			/* measured from the padding box: -10 = 9px past the 1px border; app page r5 measured -9 as a 43px reach by real taps
			   (elementFromPoint 1px steps), so -10 gives 45px */
			inset: -10px -1px;
		}
	}
</style>
