<svelte:options runes={true} />

<script lang="ts">
	/**
	 * A /rollouts ROW = ONE CHANGE (exp/rollouts-improve, 2026-12-04). Role: the page's list row, as StrandRow was, re-cut so the row is about a change.
	 * Why not StrandRow: it is one PLACE per row with a step strand; this row is one change across its places, with no strand (a strand may not stand
	 * for environments, lib/CLAUDE.md) and a short reason. StrandRow stays for ?opt=before.
	 * Anatomy, one x per column in every row of the card (wide card, one line, 48px):
	 *   mark (the most urgent place) · #PR + change title (+N more changes, a quiet disclosure) · app · the places (env chips; a per-place
	 *   mark only when the places differ) · state word + one short reason · [author, wide cards] · age
	 * Phone (card < 720): title + age, then app + places, then the state.
	 * Reference: the film's build rows (one line, `#108 Show saved cards first`), Linear's issue row (title leads, quiet meta trails).
	 */
	import StatusMark from '$lib/components/StatusMark.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import Avatar from '$lib/components/Avatar.svelte';
	import CauseText from '$lib/components/CauseText.svelte';
	import { UndoOutline, PlaySolid } from 'flowbite-svelte-icons';
	import { truthAttrs } from '../data';
	import { envTheme, markRecoveredOf, type MarkState } from '../rollout-view';
	import ChangeItems from './ChangeItems.svelte';
	import { atoms } from '$lib/components/atoms/atoms-context';
	import type { ChangeRow, PlaceTok } from './change-rows';

	let { row }: { row: ChangeRow } = $props();
	/* the check timer ("3 min left"), as StrandRow reads it: the lead place's bake progress */
	const AT = atoms();
	const pg = $derived(row.mark === 'checking' && AT.progress ? (AT.progress.get(row.href.split('/').filter(Boolean).slice(2, 4).join('/')) ?? null) : null);
	const chg = $derived(row.change ?? null);
	const title = $derived(chg?.title || row.app);
	const more = $derived(Math.max(0, (chg?.items.length ?? 0) > 1 ? (chg?.n ?? 1) - 1 : 0));
	const who = $derived(chg?.head ?? null);
	const ref = $derived(chg?.head?.pr && !more ? chg.head.ref : null);
	/* the places, one chip per tier: one place = "prod-us-east-1", several = "2 prod regions" (Chip splits tier | place) */
	const tiers = $derived.by(() => {
		const by = new Map<string, PlaceTok[]>();
		for (const p of row.places) { const g = by.get(p.tier); if (g) g.push(p); else by.set(p.tier, [p]); }
		/* the row's places in different states: a tier with several places names only the tier and each place draws its own mark after it (the marks count them) */
		return [...by.entries()].map(([tier, ps]) => ({ tier, ps, label: ps.length > 1 ? (new Set(row.places.map((p) => p.mark)).size > 1 ? tier : `${ps.length} ${tier} regions`) : ps[0].place ? (/^\d+ regions?$/.test(ps[0].place) ? ps[0].place.replace(/ (regions?)$/, ` ${tier} $1`) : `${tier}-${ps[0].place}`) : tier }));
	});
	/* a per-place mark only when the row's places are not all in one state (the row mark says it otherwise) */
	const mixed = $derived(new Set(row.places.map((p) => p.mark)).size > 1);
	const where = $derived(row.places.map((p) => [p.tier, p.place].filter(Boolean).join(' ')).join(', '));
	let open = $state(false);
	const uid = $props.id();
	const markWord: Record<MarkState, string> = { failed: 'failing', approval: 'waiting for approval', held: 'held', deploying: 'deploying', checking: 'checking' };
</script>

<li class="cr tap-zone" class:open data-key={row.key} data-change-row data-places={row.places.length} data-truth-kind="rollout" data-truth-app={row.app} data-truth-href={row.href} data-truth-group={row.row.group} {...truthAttrs(row.row)}>
	<div class="cr-in">
		<span class="cr-mk"><StatusMark state={row.mark} recovered={markRecoveredOf(row.row)} progress={pg?.fraction ?? null} /></span>
		<div class="cr-ch" data-row-change>
			{#if ref}<span class="cr-ref t-code-sm">{ref}</span>{/if}
			<a href={row.href} class="tap-link cr-tt" aria-label="{title}, {row.app} in {where}">{title}</a>
			{#if more}<button type="button" class="cr-more t-meta" aria-expanded={open} aria-controls="chg-{uid}" aria-label="{more} more change{more === 1 ? '' : 's'}" onclick={() => (open = !open)} data-change-count={chg?.n}>+{more}</button>{/if}
		</div>
		<span class="cr-where"><span class="cr-app">{row.app}</span>
		<span class="cr-pl" data-row-places>
			{#each tiers as t (t.tier)}
				<span class="cr-tier">
					<Chip role="env" theme={envTheme(t.tier)} label={t.label} wide />
					{#if mixed}{#each t.ps as p (p.key)}<a class="cr-pm" href={p.href} title="{p.place ?? p.tier}: {p.word}" aria-label="{p.place ?? p.tier} {markWord[p.mark]}"><StatusMark state={p.mark} /></a>{/each}{/if}
				</span>
			{/each}
		</span></span>
		<p class="cr-sn" title={row.why ?? undefined}><span class="cr-ld" data-state-word><CauseText parts={row.lead} /></span>{#if row.alsoYours !== undefined}<span class="cr-also" title="Also needs {row.alsoYours ? 'your ' : ''}approval" aria-label="also needs {row.alsoYours ? 'your ' : ''}approval" data-also-approval><StatusMark state="approval" yours={row.alsoYours} /></span>{/if}{#if pg?.words && !row.row.stillChecking}<span class="cr-dt tabular-nums">{pg.words}</span>{/if}{#if row.detail}<span class="cr-dt">{row.detail}</span>{/if}</p>
		<span class="cr-who t-meta" data-row-author>{#if who?.person}<Avatar name={who.person} src={who.src} size={16} /><span>{who.person}</span>{/if}</span>
		{#if row.act}
			{@const Icon = row.act.key === 'retry' ? PlaySolid : UndoOutline}
			<span class="cr-act" data-row-act={row.act.key}>
				{#if row.act.href}<a class="btn btn-secondary btn-sm" href={row.act.href} aria-label="{row.act.label} {row.app}"><Icon class="h-4 w-4" aria-hidden="true" />{row.act.label}</a>
				{:else}<button type="button" class="btn btn-secondary btn-sm" disabled title={row.act.title} aria-label="{row.act.label} {row.app}"><Icon class="h-4 w-4" aria-hidden="true" />{row.act.label}</button>{/if}
			</span>
		{/if}
		<span class="cr-age t-meta">{row.age}</span>
		{#if more && open}<div class="cr-cl"><ChangeItems items={chg?.items ?? []} id="chg-{uid}" /></div>{/if}
	</div>
</li>

<style>
	.cr { position: relative; padding: 0 16px; min-width: 0; }
	.cr:hover { background: var(--k-hover); }
	/* WIDE (card >= 720): one line. Columns are fr shares of the card, so every row's columns sit at one x. */
	.cr-in {
		display: grid; column-gap: 12px; align-items: center; min-height: 48px; padding: 8px 0; box-sizing: border-box; border-top: 1px solid var(--k-line-subtle);
		grid-template-columns: 16px minmax(0, 1.55fr) minmax(0, 1.4fr) minmax(0, 1fr) 3rem;
		grid-template-areas: 'mk ch wh sn age' '. cl cl cl cl';
	}
	:global(.cr:first-child) .cr-in { border-top: 0; }
	.cr-mk { grid-area: mk; display: grid; place-items: center; width: 16px; }
	.cr-ch { grid-area: ch; min-width: 0; font-size: 14px; line-height: 20px; }
	.cr-ref { color: var(--k-fg-subtle); display: none; margin-right: 8px; }
	.cr-tt { font-size: 14px; line-height: 20px; font-weight: 500; letter-spacing: -0.004em; color: var(--k-fg); min-width: 0; overflow-wrap: anywhere; }
	.cr-tt:hover { text-decoration: underline; }
	/* "+N": more changes in the same release, a quiet text control (no box); 44px reach */
	.cr-more { position: relative; margin-left: 6px; padding: 0 2px; border: 0; background: none; color: var(--k-fg-subtle); font-variant-numeric: tabular-nums; cursor: pointer; border-radius: 4px; }
	.cr-more::after { content: ''; position: absolute; inset: -12px -8px; }
	.cr-more:hover, .cr.open .cr-more { color: var(--k-fg); text-decoration: underline; text-underline-offset: 2px; }
	.cr-more:focus-visible { outline: 2px solid var(--k-focus, currentColor); outline-offset: 2px; }
	.cr-where { grid-area: wh; display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; min-width: 0; }
	.cr-app { font-size: 14px; line-height: 20px; color: var(--k-fg-muted); min-width: 0; overflow-wrap: anywhere; }
	.cr-pl { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; min-width: 0; }
	.cr-tier { display: inline-flex; align-items: center; gap: 4px; }
	.cr-pm { position: relative; display: inline-grid; place-items: center; z-index: 1; }
	.cr-sn { grid-area: sn; margin: 0; font-size: 14px; line-height: 20px; color: var(--k-fg-muted); min-width: 0; overflow-wrap: anywhere; }
	.cr-ld { font-weight: 500; color: var(--k-fg); }
	.cr-dt { margin-left: 8px; }
	.cr-also { display: inline-grid; vertical-align: -3px; margin-left: 8px; }
	.cr-who { grid-area: who; display: none; align-items: center; gap: 6px; min-width: 0; color: var(--k-fg-muted); white-space: nowrap; }
	.cr-age { grid-area: age; color: var(--k-fg-subtle); text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
	.cr-cl { grid-area: cl; min-width: 0; }
	/* BIG cards (>= 1280): the change's #PR before its title and its author in a column of its own */
	@container (min-width: 1280px) {
		.cr-in { grid-template-columns: 16px minmax(0, 1.7fr) minmax(0, 1.2fr) minmax(0, 1fr) minmax(0, 0.55fr) 3rem; grid-template-areas: 'mk ch wh sn who age' '. cl cl cl cl cl'; }
		.cr-who { display: flex; }
		.cr-ref { display: inline; }
	}
	/* the one quiet action of a failing row: fine pointer = over the state and age on hover / focus (opacity only, nothing moves); touch = its own line */
	.cr-act { display: flex; justify-content: flex-end; position: relative; z-index: 1; }
	.cr-act .btn { gap: 6px; }
	@media (hover: hover) and (pointer: fine) {
		.cr-act { opacity: 0; grid-row: 1; grid-column: sn-start / age-end; justify-self: end; padding-left: 24px; background: linear-gradient(90deg, transparent, var(--k-hover) 24px); }
		.cr:hover .cr-act, .cr:focus-within .cr-act { opacity: 1; }
	}
	@media (hover: none), (pointer: coarse) {
		.cr-act { grid-column: ch-start / age-end; grid-row: 3; justify-self: end; padding-top: 4px; }
	}
	/* PHONE / narrow card: the change + age, then app + places, then the state */
	@container (max-width: 719px) {
		.cr { padding: 0 12px; }
		.cr-in { grid-template-columns: 16px minmax(0, 1fr) auto; grid-template-areas: 'mk ch age' '. cl cl' '. wh wh' '. sn sn'; row-gap: 4px; column-gap: 12px; padding: 12px 0; }
		.cr-mk { align-self: start; padding-top: 2px; }
		.cr-app { font-size: 13px; line-height: 18px; }
		.cr-sn { font-size: 13px; line-height: 18px; }
		@media (hover: hover) and (pointer: fine) { .cr-act { grid-row: 1; grid-column: ch-start / age-end; } }
		@media (hover: none), (pointer: coarse) { .cr-act { grid-row: 5; grid-column: ch-start / age-end; } }
	}
</style>
