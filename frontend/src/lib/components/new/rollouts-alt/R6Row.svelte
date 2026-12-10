<svelte:options runes={true} />

<script lang="ts">
	/**
	 * R6 ROW (a-tweak, Luka 2026-12-07: "clicking a rollout must open the rollout page"; the preview pane is gone, so the row carries what only the preview had).
	 * Role: ONE rollout in the list; the whole row is ONE link to the rollout page (stretched link on the name), a chevron at the end, no selection, no sheet.
	 *   name     AppGlyph 20 + app name 14/500 (the identity convention)
	 *   env      the env tag, then the region as muted text
	 *   state    one dot + the state word ONLY when it differs from the sticky group divider's (the divider names the state once) + the reason
	 *   version  "from -> to" (what is moving / waiting: from muted, to ink), the current version at rest (muted); the shared 12px mono version token (R2-DES-3)
	 *   change   the change that is moving or waiting (13, muted, one line) + the inline Approve for a place the viewer can approve
	 *   age, chevron
	 * Wide (list container >= 800): one 44px line on the list's subgrid columns. Narrow (phone, or a narrow container beside the sidebar): three lines,
	 * line 1 name . tag . region ... age >, line 2 dot word reason . from -> to, line 3 the change (+ Approve) ONLY when there is one: 88px with it, 64px without (R2-DES-2; the list reads the same height from r6-facts).
	 * Borrows: R6's finder row, the film overview's Builds row (version mono . change . age), Home's Needs-you Approve button.
	 */
	import WaveMark from '$lib/components/WaveMark.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import AppGlyph from '$lib/components/AppGlyph.svelte';
	import { ChevronRightOutline, CheckOutline } from 'flowbite-svelte-icons';
	import { envTheme } from '../rollout-view';
	import { approveAct } from '../approvals.svelte';
	import { approvalTarget, type HomeState } from '../data';
	import { reasonOf, markOf } from './r6-model';
	import type { DirItem } from './dir-model';
	import { factsOf, approvable, rowWord } from './r6-facts';

	let { item, hs, groupWord = '' }: { item: DirItem; hs: HomeState; groupWord?: string } = $props();
	const approve = $derived(approvable(item) && item.src.kind === 'active' ? approveAct(approvalTarget(item.src.row.row as never, hs)) : undefined);
	const reason = $derived(reasonOf(item));
	/* a place the viewer can approve says "Needs you" (Home's word for it) before its reason ("Needs you  Business hours"); with no reason it
	   says what it needs, "Needs your approval", so the row under the Needs you divider is never a bare mark (Luka 2026-12-10) */
	const word = $derived(rowWord(item));
	/* the divider says the state once: the row repeats the word when it is another one (Checking under In flight, Newest under At rest), and
	   ALWAYS when a reason follows it: "Held  Business hours", "Needs you  Business hours" (R5-DES-8, as r6: the word, then the reason) */
	const showWord = $derived(word !== groupWord || !!reason);
	/* the word AND a reason: inline on a wide row; stacked (word over reason) only where the state track is short (narrow container rule below) */
	const stack = $derived(showWord && !!reason);
	const mark = $derived(markOf(item));
	/* from -> to: the build that WAITS at a gated place is its target; a moving row goes from its previous to its current build; at rest the current one */
	const fx = $derived(factsOf(item));
	const title = $derived(fx.title);
	const rest = $derived(item.state === 'rest');
	/* the link names the place, not only the app: seven checkout-api rows must be told apart by keyboard and screen reader (R2-UX-11) */
	const label = $derived([item.name, item.tier, item.place].filter(Boolean).join(' '));
</script>

<li class="r" class:two={!title && !approve} class:stk={stack} data-r6-row data-key={item.key} data-state={item.state}>
	<span class="id"><span class="nm" data-col="a"><AppGlyph name={item.name} size={20} /><a href={item.href} class="lk" aria-label={label} data-r6-link>{item.name}</a></span><span class="ev" data-col="env"><Chip role="env" theme={envTheme(item.tier)} label={item.tier} wide />{#if item.place}<span class="pl">{item.place}</span>{/if}</span></span>
	<span class="st"><span class="sn" class:sk={stack} data-col="b"><span class="mk"><WaveMark {mark} /></span>{#if showWord}<span class="wd" data-state-word>{word}</span>{/if}{#if reason}<span class="dt">{reason}</span>{/if}</span>
	<span class="ve" data-col="ver">{#if fx.from}<span class="vf">{fx.from}</span>{/if}<span class="vg">{#if fx.from}<span class="ar" aria-label="to">→</span>{:else if !rest}<span class="ar" aria-label="first deploy to">→</span>{/if}{#if fx.to}<span class="vt" class:cur={rest}>{fx.to}</span>{/if}</span></span></span>
	{#if title}<span class="ti" data-col="change"><span class="tt">{title}</span></span>{/if}
	{#if approve}<button type="button" class="btn btn-primary btn-xs ap" onclick={(e) => approve.onclick?.(e)} {...approve.data ?? {}}><CheckOutline class="h-4 w-4" aria-hidden="true" />Approve</button>{/if}
	<span class="ag" data-col="d">{item.age}</span>
	<span class="ch" aria-hidden="true"><ChevronRightOutline class="h-4 w-4" /></span>
</li>

<style>
	/* narrow: three lines in an own grid; areas: line 1 id . age . chevron, line 2 state . version, line 3 change . Approve */
	.r { position: relative; display: grid; grid-template-columns: minmax(0, 1fr) auto auto; grid-template-areas: 'id ag ch' 'st st st' 'ti ap ap'; align-items: center; column-gap: 8px; row-gap: 4px; height: 88px; padding: 8px 16px; box-sizing: border-box; border-top: 1px solid var(--k-line-subtle); min-width: 0; align-content: center; }
	.r:hover { background: var(--k-hover); }
	:global(.gh + .r) { border-top: 0; }
	.id { grid-area: id; display: flex; align-items: center; gap: 8px; min-width: 0; white-space: nowrap; }
	.nm { display: inline-flex; align-items: center; gap: 8px; flex: 0 1 auto; min-width: 0; }
	.lk { min-width: 0; overflow: hidden; text-overflow: ellipsis; font-size: 14px; line-height: 20px; font-weight: 500; letter-spacing: -0.004em; color: var(--k-fg); text-decoration: none; }
	/* the stretched link: the whole row is the click target (and the focus ring) */
	.lk::after { content: ''; position: absolute; inset: 0; }
	.lk:focus-visible { outline: none; }
	.lk:focus-visible::after { outline: 2px solid var(--k-focus); outline-offset: -2px; }
	.ev { display: flex; align-items: center; gap: 8px; min-width: 0; flex: 0 1000 auto; }
	.ev :global(.chip) { flex: none; }
	.pl { min-width: 0; overflow: hidden; text-overflow: ellipsis; font-size: 13px; line-height: 20px; color: var(--k-fg-muted); }
	.st { grid-area: st; display: flex; align-items: center; gap: 12px; min-width: 0; }
	.sn { flex: 0 1 auto; display: flex; align-items: center; gap: 4px; min-width: 0; font-size: 12px; line-height: 16px; font-weight: 500; color: var(--k-fg); }
	.mk { display: inline-flex; flex: none; margin: 0 0 0 -4px; }
	.wd { flex: none; white-space: nowrap; }
	/* the reason starts at the word's x when the divider already said the word (R1-DES-6) */
	.wd + .dt { margin-left: 2px; }
	.dt { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 400; color: var(--k-fg-subtle); }
	/* the shared mono version token: 12/16, from in subtle ink, to in ink, at rest the current build muted (as /changes, B and C) */
	.ve { flex: 0 1 auto; display: inline-flex; align-items: center; gap: 4px; min-width: 0; font-family: var(--font-mono, ui-monospace, monospace); font-size: 12px; line-height: 16px; color: var(--k-fg); white-space: nowrap; overflow: hidden; }
	/* when the column is short the from-build gives way first; the build it moves TO stays whole */
	.vf { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; color: var(--k-fg-subtle); }
	.vt { flex: none; }
	/* the arrow travels with the build it points at, so a wrapped move reads "from" over "-> to", never a dangling arrow */
	.vg { display: inline-flex; align-items: center; gap: 4px; flex: none; }
	.ar { flex: none; }
	.ar { font-family: var(--font-sans); color: var(--k-fg-subtle); }
	.vt.cur { color: var(--k-fg-muted); }
	/* stacked state: mark . word on line 1, the reason under the word (same x as every other row's reason); two 16px lines */
	.sn.sk { display: grid; grid-template-columns: auto minmax(0, 1fr); column-gap: 4px; row-gap: 0; align-items: center; }
	.sn.sk .mk { grid-row: 1; }
	.sn.sk .wd { grid-column: 2; grid-row: 1; }
	.sn.sk .dt { grid-column: 2; grid-row: 2; margin-left: 0; }
	.r.stk { height: 104px; }
	.r.stk.two { height: 80px; }
	/* no change to name: two lines, no empty third (R2-DES-2) */
	.r.two { height: 64px; grid-template-areas: 'id ag ch' 'st st st'; }
	.ti { grid-area: ti; min-width: 0; font-size: 13px; line-height: 20px; color: var(--k-fg-muted); }
	.tt { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.ap { grid-area: ap; justify-self: end; position: relative; z-index: 1; gap: 8px; flex: none; }
	.ag { grid-area: ag; font-size: 12px; line-height: 16px; color: var(--k-fg-subtle); font-variant-numeric: tabular-nums; white-space: nowrap; text-align: right; }
	.ch { grid-area: ch; display: inline-flex; color: var(--k-fg-subtle); }
	/* narrow: every secondary line hangs on the NAME track (glyph 20 + gap 8 = 28px); the state dot hangs in the glyph gutter, centred under the glyph
	   (slot 16 at -26 -> dot centre at 10 = glyph centre), so a row has two left edges: glyph/dot, and name/word/reason/change (R4-DES-4, as c-redesign) */
	@container rl (max-width: 799.98px) {
		.st, .ti { padding-left: 28px; }
		/* R5-DES-10: line 3 spans the whole row (a span over the 1fr track does not size the age / chevron tracks), Approve at its end, so the
		   age and the chevron sit on the same right edge on every row */
		.ti { grid-area: auto; grid-row: 3; grid-column: 1 / -1; }
		.ap { grid-area: auto; grid-row: 3; grid-column: 1 / -1; justify-self: end; }
		.r:has(.ap) .ti { padding-right: 104px; }
		.mk { margin: 0 6px 0 -26px; }
		/* narrow: the state word never gives way (it ran under the builds), and there is no room for both builds whole, so the row shows the
		   build it moves TO, whole, and leaves the from-build to the preview instead of cutting it to "0.3…" (Luka 2026-12-10) */
		.sn { flex: none; }
		.vf { display: none; }
		/* narrow: word and reason on one line (R5): no stacked height */
		.sn.sk { display: flex; }
		.sn.sk .mk { margin: 0 6px 0 -26px; }
		.sn.sk .dt { margin-left: 2px; }
		.r.stk { height: 88px; }
		.r.stk.two { height: 64px; }
	}
	/* wide: the list's subgrid; one 44px line, columns at ONE x down the list */
	@container rl (min-width: 800px) {
		.r { grid-column: 1 / -1; grid-template-columns: subgrid; grid-template-areas: none; grid-auto-flow: column; height: 44px; padding: 0; row-gap: 0; column-gap: inherit; }
		.id, .st { display: contents; }
		.nm, .ev, .sn, .ve, .ti, .ap, .ag, .ch { grid-area: auto; grid-row: 1; }
		.r.two, .r.stk, .r.stk.two { height: 44px; }
		/* never cut a build off (Luka 2026-12-10, "0.3…"): when from -> to does not fit the column, the from-build takes line 1 and "-> to"
		   line 2, two 16px lines inside the 44px row, like the stacked state */
		.ve { display: inline-flex; flex-wrap: wrap; align-content: center; column-gap: 4px; row-gap: 0; overflow: hidden; }
		.vf { flex: none; overflow: visible; text-overflow: clip; }
		.nm { grid-column: 2; }
		.ev { grid-column: 3; }
		.sn { grid-column: 4; }
		.ve { grid-column: 5; }
		.ti { grid-column: 6; }
		.ag { grid-column: 7; }
		.ch { grid-column: 8; justify-self: end; }
		/* R5-DES-2: Approve takes the age slot (age + chevron tracks, reaching a little into the change's end), so the change keeps its track */
		.r:has(.ap) .ag { visibility: hidden; }
		.ap { grid-column: 7 / 9; justify-self: end; }
		.r:has(.ap) .ti { padding-right: var(--ap-over, 16px); }
		/* the word and its reason on one line: "Held  Business hours" */
		.sn.sk { display: flex; }
		.sn.sk .dt { margin-left: 2px; }
	}
	/* a short state track (container 800-1099, e.g. 1280 beside the sidebar): word over reason, two 16px lines inside the 44px row */
	@container rl (min-width: 800px) and (max-width: 1099.98px) {
		.sn.sk { display: grid; }
		.sn.sk .dt { margin-left: 0; }
		/* "Needs your approval" is wider than this track: it wraps to two 16px lines inside the 44px row instead of running into the builds */
		.wd { flex: 0 1 auto; min-width: 0; white-space: normal; }
	}
</style>
