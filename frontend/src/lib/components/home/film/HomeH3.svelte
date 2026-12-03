<svelte:options runes={true} />

<script lang="ts">
	/**
	 * HOME, TAKE H3 "BOARD" (exp/home-film, ?opt=h3). One idea: everything of yours on ONE drawing of your environments, the film's
	 * Progress canvas compressed to one line per item.
	 * The environments are named once, as the film's tags over their columns (DEV · STAGING · PROD), on the canvas's dotted ground. Every
	 * item of yours is a lane across them: the asks first (with their one action), then your changes. Where an item is is the raised
	 * disc with its mark; where it has been is the film dot on a solid line; where it is going is a hollow ring on a dashed line; a gate it
	 * waits at sits on the line between two columns. The state word sits once at the lane's end (or the action's verb does). The eye reads
	 * the columns, not the text. The Fleet keeps main's fluid side column (2fr : 1fr here: the board needs the width).
	 * Why a shared-column drawing and not a table: the cells hold no text, only marks on the promotion path; the columns are the film's
	 * place columns (Progress). One list, one column of lanes, never split.
	 */
	import { GridOutline, UndoOutline } from 'flowbite-svelte-icons';
	import Card from '$lib/components/Card.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import AppGlyph from '$lib/components/AppGlyph.svelte';
	import ApproveButton from '$lib/components/new/ApproveButton.svelte';
	import { envTheme } from '$lib/components/new/rollout-view';
	import { TIERS } from '$lib/components/new/change-view';
	import FilmMark from './FilmMark.svelte';
	import FleetFilm from './FleetFilm.svelte';
	import { homeFilm, type Track, type Mark } from './home-film';
	import { needsRollup } from './rollups';
	import type { HomeState } from '$lib/components/new/data';
	let { hs }: { hs: HomeState } = $props();
	/** the board keeps to one screen: the rest of your changes are one click away on /changes */
	const LIMIT = 8;
	const F = $derived(homeFilm(hs));

	type Lane = { key: string; kind: 'need' | 'change'; app: string; name: string; ref: string | null; href: string; word: string; age: string | null; track: Track; recovered: boolean; need?: (typeof F.needs)[number] };
	const lanes = $derived<Lane[]>([
		...F.needs.map((n) => ({ key: n.key, kind: 'need' as const, app: n.app, name: n.app, ref: n.ref, href: n.href, word: n.word, age: n.age, track: n.track, recovered: n.recovered, need: n })),
		...F.tracks.slice(0, LIMIT).map((t) => ({ key: t.key, kind: 'change' as const, app: t.app, name: t.title, ref: t.ref, href: t.href, word: t.word, age: t.age, track: t.track, recovered: t.recovered }))
	]);
	/* the board's columns: every tier any lane passes through, in promotion order */
	const cols = $derived(TIERS.filter((t) => lanes.some((l) => l.track.stops.some((s) => s.tier === t))));
	const firstApproval = $derived(lanes.findIndex((l) => !!l.need?.approve));
	type Cell = { tier: string; kind: 'done' | 'here' | 'next' | 'pass' | 'none'; mark: Mark | null; l: boolean; r: boolean; ls: boolean; rs: boolean; gateAfter: Mark | null; gateBefore: Mark | null };
	/** one lane's cells over the board's columns: a line from the item's first column to its last (through a column its app does not
	 *  have, as a plain pass), solid up to where the item has reached, dashed beyond; the gate it waits at on the line after the column it reached */
	function cellsOf(l: Lane): Cell[] {
		const at = (t: string) => (cols as string[]).indexOf(t);
		const idx = l.track.stops.map((s) => at(s.tier));
		const firstC = Math.min(...idx), lastC = Math.max(...idx);
		/* reached: the furthest column the item is at or has been through */
		const reachedStops = l.track.stops.filter((s) => s.kind !== 'next');
		const reached = reachedStops.length ? Math.max(...reachedStops.map((s) => at(s.tier))) : -1;
		const gateCol = l.track.gateAfter === null ? null : l.track.gateAfter < 0 ? -1 : at(l.track.stops[l.track.gateAfter].tier);
		return cols.map((tier, c) => {
			const s = l.track.stops.find((x) => x.tier === tier) ?? null;
			const inside = c >= firstC && c <= lastC;
			return {
				tier, kind: s ? s.kind : inside ? 'pass' : 'none', mark: s ? s.mark : null,
				l: inside && c > firstC, r: inside && c < lastC,
				ls: c <= reached && c > firstC, rs: c < reached,
				gateAfter: gateCol === c ? l.track.gateMark : null,
				gateBefore: gateCol === -1 && c === firstC ? l.track.gateMark : null
			};
		});
	}
	const yours = $derived(F.tracks.length);
	const rollupText = $derived([needsRollup(F) !== 'All clear' ? needsRollup(F) : '', yours ? `${yours} in flight` : ''].filter(Boolean).join(' · ') || 'Nothing in flight');
</script>

<div class="w-full px-4 py-6 max-sm:pt-4 sm:px-6" data-page="home" data-truth-page="home" data-home-opt="h3">
	<h1 class="sr-only">Home</h1>
	<div class="hf" data-layout="aside-fluid" data-layout-reason="main's Home: your work beside the Fleet (Luka kept it 2026-12-03)">
		<div class="hf-main" data-home-main>
			<Card icon={GridOutline} title="Your work" padded={false} id="attention">
				{#snippet rollup()}<span class="t-meta tabular-nums text-fg-subtle" data-board-rollup>{rollupText}{#if F.landedToday} · <a href={F.landedToday.href} class="relative z-[1] hover:text-fg hover:underline" title={F.landedToday.title} data-landed-today>{F.landedToday.count} landed today ›</a>{/if}</span>{/snippet}
				<div class="bd" style="--bd-cols: {cols.length}" data-board data-layout="canvas">
					<div class="bd-head" aria-hidden="true">
						<span></span>
						{#each cols as t (t)}<span class="bd-col"><Chip role="env" theme={envTheme(t)} label={t} wide /></span>{/each}
						<span></span>
					</div>
					{#if !lanes.length}
						<p class="bd-calm"><FilmMark mark="done" /><span>Nothing needs you, nothing in flight</span></p>
					{/if}
					<ul class="m-0 list-none p-0">
						{#each lanes as l, i (l.key)}
							{#if i === F.needs.length && F.needs.length}<li class="bd-split" aria-hidden="true"></li>{/if}
							<li class="bd-lane tap-zone" data-lane={l.kind} data-truth-app={l.app} data-section={l.kind === 'need' ? 'attention' : 'mine'}>
								<span class="bd-name">
									<AppGlyph name={l.app} size={20} />
									{#if l.kind === 'change' && l.ref}<span class="bd-ref">{l.ref}</span>{/if}
									<a href={l.href} class="tap-link bd-title">{l.name}</a>
								</span>
								{#each cellsOf(l) as c (c.tier)}
									<span class="bd-cell bd-cell--{c.kind}" class:bd-l={c.l} class:bd-r={c.r} class:bd-ls={c.ls} class:bd-rs={c.rs} data-cell={c.tier} data-cell-kind={c.kind}>
										{#if c.gateBefore}<span class="bd-gate bd-gate--before"><FilmMark mark={c.gateBefore} label="Waiting before {c.tier}" /></span>{/if}
										{#if c.kind === 'here'}<span class="bd-here"><FilmMark mark={c.mark!} recovered={l.recovered} /></span>
										{:else if c.kind === 'done' || c.kind === 'next'}<span class="bd-node"><FilmMark mark={c.mark!} /></span>{/if}
										{#if c.gateAfter}<span class="bd-gate"><FilmMark mark={c.gateAfter} label="Waiting before the next environment" /></span>{/if}
									</span>
								{/each}
								<span class="bd-act">
									{#if l.need?.approve}<ApproveButton target={l.need.approve} fallbackHref={l.href} class="btn {i === firstApproval ? 'btn-primary' : 'btn-secondary'} btn-sm" />
									{:else if l.need?.rollbackHref}<a href={l.need.rollbackHref} class="btn btn-secondary btn-sm relative z-[1]"><UndoOutline class="h-4 w-4" aria-hidden="true" />Roll back</a>
									{:else}<span class="bd-word" data-lane-word>{l.word}</span>{#if l.age}<span class="bd-age">{l.age}</span>{/if}{/if}
								</span>
							</li>
						{/each}
					</ul>
					{#if F.tracks.length > LIMIT}<a href="/changes" class="bd-more t-meta" data-more-changes>{F.tracks.length - LIMIT} more on Changes ›</a>{/if}
				</div>
			</Card>
		</div>
		<aside class="hf-side" aria-label="Fleet" data-home-side><FleetFilm trouble={F.fleet.trouble} deploys={F.fleet.deploys} /></aside>
	</div>
</div>

<style>
	.hf { display: flex; flex-direction: column; gap: 16px; }
	.hf-main { display: flex; flex-direction: column; gap: 16px; min-width: 0; }
	.hf-side { min-width: 0; }
	@media (min-width: 1024px) {
		.hf { display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 1fr); align-items: start; gap: 16px; }
	}
	/* the film's Progress ground: a quiet dot lattice on the canvas */
	.bd { --bd-grid: minmax(0, 1fr) repeat(var(--bd-cols), minmax(3rem, 4.5rem)) 7.5rem; padding-bottom: 8px; background-image: radial-gradient(circle, color-mix(in oklab, var(--k-fg) 9%, transparent) 1px, transparent 1.2px); background-size: 16px 16px; background-position: 8px 8px; }
	.bd-head, .bd-lane { display: grid; grid-template-columns: var(--bd-grid); align-items: center; column-gap: 0; padding: 0 16px; }
	.bd-head { height: 44px; }
	.bd-col { display: flex; justify-content: center; }
	.bd-lane { position: relative; min-height: 48px; }
	.bd-lane:hover { background: color-mix(in oklab, var(--k-hover) 80%, transparent); }
	.bd-split { height: 1px; margin: 4px 16px; background: var(--k-line); }
	.bd-name { display: inline-flex; align-items: center; gap: 8px; min-width: 0; padding-right: 16px; }
	.bd-ref { flex: none; font-family: var(--font-mono, ui-monospace, monospace); font-size: 12px; color: var(--k-fg-subtle); }
	.bd-title { min-width: 0; font-size: 14px; font-weight: 500; color: var(--k-fg); }
	.bd-cell { position: relative; display: flex; align-items: center; justify-content: center; height: 48px; }
	/* the lane: a line from the cell's centre to each neighbour; solid where the item has been, dashed where it is going */
	.bd-l::before, .bd-r::after { content: ''; position: absolute; top: 50%; height: 0; border-top: 1px dashed var(--k-line-strong); }
	.bd-l::before { left: 0; right: 50%; }
	.bd-r::after { left: 50%; right: 0; }
	.bd-ls::before, .bd-rs::after { border-top-style: solid; border-top-color: color-mix(in oklab, var(--k-fg) 35%, transparent); }
	.bd-node, .bd-here { position: relative; z-index: 1; display: inline-grid; place-items: center; border-radius: 999px; background: var(--k-surface); }
	.bd-node { width: 20px; height: 20px; }
	/* where the item is: the film's raised place (surface, strong edge, 1px shadow), as a 28 disc */
	.bd-here { width: 28px; height: 28px; border: 1px solid var(--k-line-strong); box-shadow: 0 1px 2px color-mix(in oklab, var(--k-fg) 8%, transparent); }
	.bd-word { font-size: 12px; font-weight: 500; color: var(--k-fg-muted); white-space: nowrap; }
	.bd-gate { position: absolute; right: 0; top: 50%; z-index: 2; transform: translate(50%, -50%); display: inline-grid; place-items: center; width: 22px; height: 22px; border-radius: 999px; background: var(--k-surface); }
	.bd-gate--before { right: auto; left: 0; transform: translate(-50%, -50%); }
	.bd-act { display: flex; align-items: baseline; justify-content: flex-end; gap: 8px; }
	.bd-age { min-width: 2rem; text-align: right; font-size: 12px; color: var(--k-fg-subtle); font-variant-numeric: tabular-nums; }
	.bd-more { position: relative; display: flex; align-items: center; min-height: 40px; padding: 0 16px 0 44px; color: var(--k-fg-subtle); }
	.bd-more:hover { color: var(--k-fg); }
	.bd-calm { display: flex; align-items: center; gap: 12px; min-height: 48px; margin: 0; padding: 0 16px; font-size: 14px; font-weight: 500; color: var(--k-fg-muted); }
	@media (max-width: 639.98px) {
		.bd { --bd-grid: repeat(var(--bd-cols), minmax(0, 1fr)); }
		.bd-head > span:first-child, .bd-head > span:last-child { display: none; }
		.bd-head, .bd-lane { padding: 0 8px; }
		.bd-lane { grid-template-columns: var(--bd-grid); padding-top: 10px; }
		.bd-name { grid-column: 1 / -1; padding: 0 8px; }
		.bd-act { grid-column: 1 / -1; justify-content: flex-start; padding: 0 8px 10px; }
		.bd-act:empty { display: none; }
	}
</style>
