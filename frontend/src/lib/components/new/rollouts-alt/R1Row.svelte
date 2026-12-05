<svelte:options runes={true} />

<script lang="ts">
	/**
	 * R1 ROW (rollouts-alt r1, Vercel's deployment row). Role: ONE change in the Deployments feed, one 48px line.
	 * Why not ChangeRowItem: that row leads with the state mark and prints the places as env chips; this one leads with the app glyph, ends with a
	 * progress track and keeps the state in ONE column (mark + word + short detail). Same data (ChangeRow / classifyChanges), a different order.
	 *   glyph . title (14/500) #PR . author (13 quiet) | app (13 muted) | track (done dot / here pill / next dashed) | mark + state word + detail | age (right)
	 * Hover (pointer devices): a failing row's quiet Roll back / Retry REPLACES the age slot. Phone (card < 720): title + age, then app and state, then the track.
	 * The row is a subgrid of the card's one column grid (RolloutsR1 `.rg`), so every column sits at one x in every group.
	 */
	import AppGlyph from '$lib/components/AppGlyph.svelte';
	import StatusMark from '$lib/components/StatusMark.svelte';
	import CauseText from '$lib/components/CauseText.svelte';
	import FilmMark from '$lib/components/home/film/FilmMark.svelte';
	import { UndoOutline, PlaySolid } from 'flowbite-svelte-icons';
	import { markRecoveredOf } from '../rollout-view';
	import { truthAttrs } from '../data';
	import { stateWord } from '../state-words';
	import R1Track from './R1Track.svelte';
	import type { R1Row } from './r1-model';

	let { item }: { item: R1Row } = $props();
	const ch = $derived(item.kind === 'change' ? item.row : null);
	const title = $derived(item.kind === 'landed' ? item.title : (ch?.change?.title || item.app));
	const href = $derived(item.kind === 'landed' ? item.href : ch!.href);
	const more = $derived(ch ? Math.max(0, (ch.change?.items.length ?? 0) > 1 ? (ch.change?.n ?? 1) - 1 : 0) : 0);
	const ref = $derived(item.kind === 'landed' ? item.ref : (!more && ch?.change?.head?.pr ? ch.change.head.ref : null));
	const person = $derived(item.kind === 'landed' ? item.person : (ch?.change?.head?.person ?? null));
	const age = $derived(item.kind === 'landed' ? item.age : ch!.age);
	const detail = $derived(ch ? (ch.detail ?? '') : '');
	const act = $derived(ch?.act ?? null);
	const who = $derived([ref, person].filter(Boolean).join(' · '));
</script>

<li class="r" data-r1-row data-key={item.key} data-kind={item.kind} data-state={ch ? ch.mark : 'landed'} data-truth-kind="rollout" data-truth-app={item.app} data-truth-href={href} {...(ch ? truthAttrs(ch.row) : {})}>
	<div class="in">
		<span class="gl"><AppGlyph name={item.app} size={20} /></span>
		<div class="ti">
			<a {href} class="tap-link tt" title={title}>{title}</a>{#if more}<span class="mo t-meta" title="{more} more change{more === 1 ? '' : 's'} in this release">+{more}</span>{/if}
			{#if who}<span class="id">{#if ref}{ref}{/if}{#if person}<span class="pe">{ref ? ' · ' : ''}{person}</span>{/if}</span>{/if}
		</div>
		<span class="ap">{item.app}</span>
		<span class="tk"><R1Track track={item.track} /></span>
		<p class="sn" title={ch?.why ?? undefined}>
			{#if ch}
				<span class="mk"><StatusMark state={ch.mark} recovered={markRecoveredOf(ch.row)} /></span><span class="wd" data-state-word><CauseText parts={ch.lead} /></span>{#if detail}<span class="dt">{detail}</span>{/if}
			{:else}
				<span class="mk"><FilmMark mark="done" /></span><span class="wd" data-state-word>{stateWord('done') ?? 'Deployed'}</span>
			{/if}
		</p>
		<span class="en">
			<span class="ag">{age}</span>
			{#if act}
				{@const Icon = act.key === 'retry' ? PlaySolid : UndoOutline}
				<span class="ac" data-row-act={act.key}>
					{#if act.href}<a class="btn btn-secondary btn-sm" href={act.href} aria-label="{act.label} {item.app}"><Icon class="h-4 w-4" aria-hidden="true" />{act.label}</a>
					{:else}<button type="button" class="btn btn-secondary btn-sm" disabled title={act.title} aria-label="{act.label} {item.app}"><Icon class="h-4 w-4" aria-hidden="true" />{act.label}</button>{/if}
				</span>
			{/if}
		</span>
	</div>
</li>

<style>
	.r { position: relative; min-width: 0; padding: 0 12px; }
	.r:hover { background: var(--k-hover); }
	.in { display: grid; align-items: center; min-height: 48px; box-sizing: border-box; border-top: 1px solid var(--k-line-subtle); min-width: 0; }
	:global(.r:first-child) .in { border-top: 0; }
	.gl { grid-column: gl; display: grid; place-items: center; }
	.ti { grid-column: ti; display: flex; align-items: baseline; flex-wrap: wrap; gap: 0 8px; min-width: 0; }
	.tt { font-size: 14px; line-height: 20px; font-weight: 500; letter-spacing: -0.004em; color: var(--k-fg); min-width: 0; border-radius: 4px; }
	.tt:hover { text-decoration: underline; text-underline-offset: 2px; }
	.tt:focus-visible { outline: 2px solid var(--k-focus); outline-offset: 2px; }
	.mo { color: var(--k-fg-subtle); font-variant-numeric: tabular-nums; }
	.pe { white-space: nowrap; }
	.id { font-size: 13px; line-height: 20px; color: var(--k-fg-subtle); white-space: nowrap; }
	.ap { grid-column: ap; font-size: 13px; line-height: 20px; color: var(--k-fg-muted); min-width: 0; overflow-wrap: anywhere; }
	.tk { grid-column: tk; min-width: 0; }
	.sn { grid-column: sn; margin: 0; display: flex; align-items: center; gap: 8px; min-width: 0; font-size: 12px; line-height: 16px; font-weight: 500; color: var(--k-fg-muted); white-space: nowrap; }
	.mk { display: inline-grid; flex: none; }
	.wd { color: var(--k-fg); }
	.dt { font-weight: 400; color: var(--k-fg-subtle); overflow: hidden; text-overflow: ellipsis; min-width: 0; }
	.en { grid-column: en; display: grid; justify-items: end; align-items: center; }
	.en > * { grid-area: 1 / 1; }
	.ag { font-size: 12px; line-height: 16px; color: var(--k-fg-subtle); text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
	.ac { display: flex; position: relative; z-index: 1; opacity: 0; pointer-events: none; }
	.ac .btn { gap: 8px; }
	@media (hover: hover) and (pointer: fine) {
		.r:hover .ac, .r:focus-within .ac { opacity: 1; pointer-events: auto; }
		.r:hover .ag, .r:focus-within .ag { opacity: 0; }
	}
	@media (hover: none), (pointer: coarse) { .ac { display: none; } }
	@container (min-width: 720px) {
		.r { padding: 0; display: grid; grid-column: 1 / -1; grid-template-columns: subgrid; }
		.in { grid-column: 1 / -1; grid-template-columns: subgrid; }
		.ti { flex-wrap: nowrap; }
		.tt { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 0 1 auto; }
		.id { flex: none; }
	}
	/* a card under 1100 keeps the title readable: the author and the state's detail step aside */
	@container (min-width: 720px) and (max-width: 1099px) { .pe, .dt { display: none; } }
	/* PHONE: glyph + title (+ who) + age; then app and the state; then the track. */
	@container (max-width: 719px) {
		.in { grid-template-columns: 20px auto minmax(0, 1fr) auto; column-gap: 12px; row-gap: 4px; padding: 12px 0; align-items: start; }
		.gl { grid-column: 1; grid-row: 1; }
		.ti { grid-column: 2 / 4; grid-row: 1; }
		.en { grid-column: 4; grid-row: 1; }
		.ag { line-height: 20px; }
		.dt, .id { display: none; }
		.ap { grid-column: 2; grid-row: 2; align-self: center; }
		.sn { grid-column: 3 / 5; grid-row: 2; white-space: normal; flex-wrap: wrap; justify-content: flex-end; align-self: center; }
		.tk { grid-column: 2 / 5; grid-row: 3; padding-top: 2px; overflow-x: auto; scrollbar-width: none; }
	}
</style>
