<svelte:options runes={true} />

<script lang="ts">
	/**
	 * R3 ROW (rollouts-alt r3). Role: one CHANGE in Moving or on hold, drawn as the film does: where it is on its app's environments.
	 * Why no existing row: ChangeRowItem lists env CHIPS (what places the change covers); here the place IS the picture, so the row draws the
	 * Home StopTrack (the change's own stops, the gate on the hairline). Reference: Home's QueueRow / YourChanges (one line, track at the right of
	 * the title) and the film's build rows.
	 *   wide   mark (live pie while checking) · glyph · title · app · track · state word + "3 min left" · age
	 *   phone  mark · glyph · title · age, then app and state, then the track
	 */
	import StatusMark from '$lib/components/StatusMark.svelte';
	import AppGlyph from '$lib/components/AppGlyph.svelte';
	import CauseText from '$lib/components/CauseText.svelte';
	import StopTrack from '$lib/components/home/film/StopTrack.svelte';
	import { atoms } from '$lib/components/atoms/atoms-context';
	import { truthAttrs } from '../data';
	import { markRecoveredOf } from '../rollout-view';
	import type { MovingRow } from './r3-model';

	let { item, dense = false }: { item: MovingRow; dense?: boolean } = $props();
	const row = $derived(item.row);
	const AT = atoms();
	const pg = $derived(row.mark === 'checking' && AT.progress ? (AT.progress.get(row.href.split('/').filter(Boolean).slice(2, 4).join('/')) ?? null) : null);
	const title = $derived(row.change?.title || row.app);
	const more = $derived(Math.max(0, (row.change?.items.length ?? 0) > 1 ? (row.change?.n ?? 1) - 1 : 0));
</script>

<li class="r3r tap-zone" class:dense data-r3-row data-key={row.key} data-truth-kind="rollout" data-truth-app={row.app} data-truth-href={row.href} data-truth-group={row.row.group} {...truthAttrs(row.row)}>
	<span class="r3-lead"><span class="r3-mk"><StatusMark state={row.mark} recovered={markRecoveredOf(row.row)} progress={pg?.fraction ?? null} /></span><AppGlyph name={row.app} size={20} /></span>
	<span class="r3-tt"><a href={row.href} class="tap-link r3-title">{title}</a>{#if more}<span class="r3-more t-meta">+{more}</span>{/if}<span class="r3-app">{row.app}</span></span>
	<span class="r3-tr"><StopTrack track={item.track} size="row" /></span>
	<span class="r3-sn"><span class="r3-ld"><CauseText parts={row.lead} /></span>{#if pg?.words}<span class="r3-dt tabular-nums">{pg.words}</span>{/if}</span>
	<span class="r3-age t-meta">{row.age}</span>
</li>

<style>
	/* a SUBGRID of the card's one column grid (.r3-rows in RolloutsR3.svelte): one x per column in every row */
	.r3r { position: relative; display: grid; grid-column: 1 / -1; grid-template-columns: subgrid; column-gap: 12px; align-items: center; min-height: 52px; padding: 0 16px; border-top: 1px solid var(--k-line-subtle); }
	.r3r.dense { min-height: 44px; }
	:global(.r3-rows > .r3r:first-child) { border-top: 0; }
	.r3r:hover { background: var(--k-hover); }
	.r3-mk { display: grid; place-items: center; width: 16px; }
	.r3-lead { display: flex; align-items: center; gap: 12px; }
	.r3-tt { display: flex; align-items: baseline; gap: 8px; min-width: 0; }
	.r3-title { font-size: 14px; line-height: 20px; font-weight: 500; letter-spacing: -0.004em; color: var(--k-fg); min-width: 0; overflow-wrap: anywhere; border-radius: 4px; }
	.r3-title:hover { text-decoration: underline; text-underline-offset: 2px; }
	.r3-title:focus-visible { outline: 2px solid var(--k-focus); outline-offset: 2px; }
	.r3-more { color: var(--k-fg-subtle); flex: none; }
	.r3-app { flex: none; margin-left: 4px; font-size: 13px; line-height: 20px; color: var(--k-fg-muted); min-width: 0; overflow-wrap: anywhere; }
	.r3-tr { display: flex; min-width: 0; }
	.r3-sn { font-size: 14px; line-height: 20px; color: var(--k-fg-muted); white-space: nowrap; }
	.r3-ld { font-weight: 500; color: var(--k-fg); }
	.r3-dt { margin-left: 8px; }
	.r3-age { color: var(--k-fg-subtle); text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
	@container (max-width: 759px) {
		.r3r { grid-template-columns: 48px minmax(0, 1fr) auto; column-gap: 12px; row-gap: 4px; padding: 10px 12px; align-items: start; }
		.r3r.dense { min-height: 0; }
		.r3-lead, .r3-tt, .r3-age { grid-row: 1; }
		.r3-lead { grid-column: 1; }
		.r3-tt { grid-column: 2; }
		.r3-age { grid-column: 3; line-height: 20px; }
		.r3-tt { flex-wrap: wrap; row-gap: 2px; }
		.r3-app { flex-basis: 100%; margin-left: 0; line-height: 16px; }
		.r3-sn { grid-column: 2 / -1; grid-row: 2; font-size: 13px; line-height: 16px; white-space: normal; }
		.r3-tr { grid-column: 2 / -1; grid-row: 3; padding-top: 2px; }
	}
</style>
