<svelte:options runes={true} />

<script lang="ts">
	/**
	 * SHIPPED ROW: one change (PR), or one prod deploy with no PR (a rollback, a manual deploy), and how far it got. ROLE: the row of the change
	 * ledger on /changes/shipped, the incident cut and the app History tab.
	 * REUSE: it IS the product's `ChangeRow` (identity.ts: glyph | title over "app · #PR · avatar name" | ENV tag | mark | word | time), so the
	 * leading slot is the app glyph and the meta line reads as on In flight and Home. NEW BY DESIGN: what goes in the MARK slot, the reach track
	 * (dev - staging - prod, prod's regions as one dot), which the ledger's list draws BEFORE the tag (Shipped.svelte's `.sh-rows`); on a phone
	 * only its last dot stays, as the row's state mark. Proportions: ChangeRow's own 56px row.
	 * TRUTH (Q2 "is #N in prod"): one shape, one meaning (r2). The tag is hollow (dashed, no fill) ONLY when the change was rolled back out of
	 * that env; a change in part of its prod regions runs there, so its tag is solid and its half dot + "2 of 3 regions" say how much (the regions are
	 * the track's label). R4-UX-10: the partial word spells its count ("2 of 3 regions") and names the missing regions on hover. The word track holds one state word per row; a deploy with no PR says so by the sha in its meta line, not a word.
	 */
	import ChangeRow from './identity/ChangeRow.svelte';
	import { changeRef } from './identity/identity';
	import { NOT_DEPLOYED } from './shipped-fleet';
	import { clock, cutClock, rolledBackOf, reachTrack, stateWord, missingWord, tagReached, rollbackTitle, weekday, chainOf, type Dot, type ShipRow } from './shipped-ledger';

	let { row, cut = null, showApp = true, weekly = false }: { row: ShipRow; cut?: number | null; showApp?: boolean; /** the list groups by week: the time carries its weekday */ weekly?: boolean } = $props();
	const event = $derived(row.kind !== 'change');
	/* the track is the app's OWN chain (R6-UX-1): one dot per env it has, the furthest it ran lit, the rest still to go. Every row draws it the same way (R5-DES-5, R6-UX-8) */
	const chain = $derived(chainOf(row));
	const dots = $derived<Dot[]>(reachTrack(row));
	/* ONE word per row, the change page's own (R6-UX-3); under a cut a rolled-back row stays "Rolled back" and its hover says whether it was live then (R6-DES-1) */
	const word = $derived(stateWord(row));
	/* a deploy whose title already names its sha says it once (R7-DES-10) */
	const ref = $derived(row.pr ? changeRef({ prNumber: row.pr, repo: row.repo }) : row.sha && !row.title.includes(row.sha) ? changeRef({ sha: row.sha, repo: row.repo }) : null);
	/* nothing runs it and nothing holds it: one word, no env tag, so a tag never sits over an empty stop (R7-UX-4, R7-DES-3) */
	const nowhere = $derived(row.kind !== 'rollback' && word === NOT_DEPLOYED);
	/* rolled back from prod and running there again: the state word stays the page's, this says the rollback once (R7-UX-1) */
	const rebuilt = $derived(row.kind === 'change' && row.state !== 'rolledback' && rolledBackOf(row));
	const wordHover = $derived((cut !== null ? rollbackTitle(row, cut) : null) ?? row.wordTitle ?? (rebuilt ? `Rolled back at ${clock(row.rolledBackAt!)}, running again` : null) ?? missingWord(row));
	const more = $derived(row.apps.length - 1);
	const regions = $derived(row.regions ? `: in ${row.regions.names.join(', ')}, not yet in ${row.regions.missing.join(', ')}` : '');
	const trackLabel = $derived(row.kind === 'rollback' ? 'Rolled back in prod' : nowhere ? NOT_DEPLOYED : event ? `Deployed to ${row.far}` : `${row.runs === false ? 'Waiting at' : 'Reached'} ${row.far}${word ? `, ${word}${regions}` : ''}`);
	const strong = $derived(row.state === 'rolledback' || row.kind === 'rollback' || /^(Failing|Failed|Held|Waiting|Needs|Deploying|Checking)/.test(word));
</script>

{#snippet track()}
	<span class="sr-track" role="img" aria-label={trackLabel} data-kind={row.kind}>
		{#each dots as d, i (i)}{#if i > 0}<span class="sr-seg"></span>{/if}<span class="sr-dot" data-k={d} data-far={chain[i] === row.far || undefined}></span>{/each}
	</span>
{/snippet}
<!-- "+3" alone did not say what it counts (R4-UX-10): the other services the change ships, named on hover -->
{#snippet plus()}<span class="sr-more" title={row.apps.slice(1).join(', ')}>+{more} {more === 1 ? 'service' : 'services'}</span>{/snippet}
{#snippet auto()}{#if row.kind === 'rollback'}<span class="sr-auto">automatic</span>{:else if rebuilt}<span class="sr-auto"><span class="sr-swatch" aria-hidden="true"></span>rolled back</span>{/if}{/snippet}

<ChangeRow
	app={row.apps[0]}
	title={row.title}
	href={row.href}
	{ref}
	author={row.author}
	viewerAsYou={false}
	appInMeta={showApp}
	glyph={showApp}
	tier={nowhere ? null : row.far}
	mark={track}
	word={word || null}
	wordClass={strong ? 'text-fg' : 'text-fg-muted'}
	wordTitle={wordHover}
	appMore={more > 0 ? plus : undefined}
	tail={row.kind === 'rollback' || rebuilt ? auto : undefined}
	age={cut !== null ? cutClock(row.at, cut) : weekly ? `${weekday(row.at)} ${clock(row.at)}` : clock(row.at)}
	ageTitle={nowhere ? NOT_DEPLOYED : `${event ? 'deployed to' : 'reached'} ${row.far} at ${clock(row.at)}`}
	class="sr-row{tagReached(row) ? '' : ' sr-hollow'}"
	attrs={{ 'data-ship-row': true, 'data-state': row.state, 'data-far': row.far, 'data-kind': row.kind }}
/>

<style>
	.sr-track { display: inline-flex; align-items: center; justify-content: flex-end; min-width: var(--sr-track-w, 0px); }
	.sr-dot { width: 8px; height: 8px; border-radius: 9999px; background: var(--k-fg-subtle); flex: none; }
	.sr-dot[data-k='todo'] { background: transparent; box-shadow: inset 0 0 0 1.5px var(--k-line-strong); }
	.sr-dot[data-k='active'] { background: var(--k-active-solid); box-shadow: 0 0 0 3px color-mix(in oklab, var(--k-active-solid) 22%, transparent); }
	.sr-dot[data-k='rolled'] { background: var(--k-warning-solid); }
	.sr-dot[data-k='part'] { background: linear-gradient(90deg, var(--k-fg-subtle) 50%, transparent 50%); box-shadow: inset 0 0 0 1.5px var(--k-fg-subtle); }
	.sr-seg { width: 14px; height: 1.5px; background: var(--k-line-strong); flex: none; }
	.sr-auto { color: var(--k-fg-subtle); }
	/* R8-DES-5: the amber dash of the stat line, so a rollback weighs the same on the row as in the figures */
	.sr-swatch { display: inline-block; width: 10px; height: 4px; border-radius: 1px; background: var(--k-warning-solid); margin-right: 4px; vertical-align: middle; }
	/* HOLLOW TAG: the change is not running in that env now (rolled back out of it, or in part of its regions). The same Chip, dashed and unfilled. */
	:global(.sr-hollow .crow-tag .chip.chip-env-tier) { border-style: dashed; border-color: var(--k-line-strong); background-color: transparent; color: var(--k-fg-subtle); }
	:global(.dark .sr-hollow .crow-tag .chip.chip-env-tier) { border-color: var(--k-line-strong); background-color: transparent; color: var(--k-fg-subtle); }
	@media (max-width: 639.98px) {
		/* phone: the furthest env's dot alone is the row's mark */
		.sr-track { width: auto !important; min-width: 0 !important; }
		.sr-track > :not([data-far]) { display: none; }
	}
</style>
