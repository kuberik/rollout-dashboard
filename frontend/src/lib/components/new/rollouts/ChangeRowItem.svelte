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
	import { envTheme, markRecoveredOf } from '../rollout-view';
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
	/* each place is drawn ONE way (craft r1 major, truth r1 #7): one env chip per tier; one place = its region chip ("PROD | us-east-2"), several = the
	   tier chip + "×N", the places and their states on hover. Never a bare mark: the row mark is the most urgent place, the state column says it. */
	const tiers = $derived.by(() => {
		const by = new Map<string, PlaceTok[]>();
		for (const p of row.places) { const g = by.get(p.tier); if (g) g.push(p); else by.set(p.tier, [p]); }
		return [...by.entries()].map(([tier, ps]) => {
			const one = ps.length === 1 ? ps[0] : null;
			const label = one?.place && !/^\d+ regions?$/.test(one.place) ? `${tier}-${one.place}` : tier;
			const n = one ? (one.place && /^(\d+) regions?$/.exec(one.place)?.[1]) || null : String(ps.length);
			const hover = ps.map((p) => `${[p.tier, p.place].filter(Boolean).join(' ')}: ${p.word}`).join('\n');
			return { tier, ps, label, n, hover };
		});
	});
	const where = $derived(row.places.map((p) => [p.tier, p.place].filter(Boolean).join(' ')).join(', '));
	/* "+N" opens the OTHER changes of the release only (the head is the row's own title), one identifier kind: #PR refs only when every change has one */
	const others = $derived.by(() => {
		const items = (chg?.items ?? []).filter((c) => c.key !== chg?.head?.key);
		const allPr = items.every((c) => c.pr);
		return allPr ? items : items.map((c) => ({ ...c, ref: '' }));
	});
	let open = $state(false);
	const uid = $props.id();
</script>

<li class="cr tap-zone" class:open data-key={row.key} data-change-row data-places={row.places.length} data-truth-kind="rollout" data-truth-app={row.app} data-truth-href={row.href} data-truth-group={row.row.group} {...truthAttrs(row.row)}>
	<div class="cr-in">
		<span class="cr-mk"><StatusMark state={row.mark} recovered={markRecoveredOf(row.row)} progress={pg?.fraction ?? null} /></span>
		<span class="cr-ref t-code-sm" data-row-ref>{ref ?? ''}</span>
		<div class="cr-ch" data-row-change>
			<a href={row.href} class="tap-link cr-tt" aria-label="{title}, {row.app} in {where}">{title}</a>{#if more}<button type="button" class="cr-more t-meta" aria-expanded={open} aria-controls="chg-{uid}" aria-label="{more} more change{more === 1 ? '' : 's'} in this release" onclick={() => (open = !open)} data-change-count={chg?.n}>+{more}</button>{/if}
		</div>
		<span class="cr-where"><span class="cr-app">{row.app}</span>
		<span class="cr-pl" data-row-places>
			{#each tiers as t (t.tier)}
				<span class="cr-tier" title={t.hover}><Chip role="env" theme={envTheme(t.tier)} label={t.label} wide />{#if t.n}<span class="cr-n t-meta" aria-label="{t.n} places">×{t.n}</span>{/if}</span>
			{/each}
		</span></span>
		<p class="cr-sn" title={row.why ?? undefined}><span class="cr-ld" data-state-word><CauseText parts={row.lead} /></span>{#if row.alsoYours !== undefined}<span class="cr-also" title="Also needs {row.alsoYours ? 'your ' : ''}approval" aria-label="also needs {row.alsoYours ? 'your ' : ''}approval" data-also-approval><StatusMark state="approval" yours={row.alsoYours} /></span>{/if}{#if pg?.words && !row.row.stillChecking}<span class="cr-dt tabular-nums">{pg.words}</span>{/if}{#if row.detail}<span class="cr-dt">{row.detail}</span>{/if}</p>
		<span class="cr-who t-meta" data-row-author>{#if who?.person}<Avatar name={who.person} src={who.src} size={16} /><span>{who.person}</span>{/if}</span>
		<span class="cr-end">
			<span class="cr-age t-meta">{row.age}</span>
			{#if row.act}
				{@const Icon = row.act.key === 'retry' ? PlaySolid : UndoOutline}
				<span class="cr-act" data-row-act={row.act.key}>
					{#if row.act.href}<a class="btn btn-secondary btn-sm" href={row.act.href} aria-label="{row.act.label} {row.app}"><Icon class="h-4 w-4" aria-hidden="true" />{row.act.label}</a>
					{:else}<button type="button" class="btn btn-secondary btn-sm" disabled title={row.act.title} aria-label="{row.act.label} {row.app}"><Icon class="h-4 w-4" aria-hidden="true" />{row.act.label}</button>{/if}
				</span>
			{/if}
		</span>
		{#if more && open}<div class="cr-cl"><ChangeItems items={others} id="chg-{uid}" /></div>{/if}
	</div>
</li>

<style>
	/* WIDE (card >= 720): ONE 48px line. The row is a SUBGRID of the card's one column grid (Rollouts.svelte `.rg`): the meta columns are sized to
	   their content (capped), the title takes the rest, so every column sits at one x in every group and nothing is stretched (craft r1 #1, 2560). */
	.cr { position: relative; min-width: 0; padding: 0 16px; }
	.cr:hover { background: var(--k-hover); }
	.cr-in { display: grid; align-items: center; min-height: 48px; box-sizing: border-box; border-top: 1px solid var(--k-line-subtle); min-width: 0; }
	:global(.cr:first-child) .cr-in { border-top: 0; }
	.cr-mk { grid-column: mk; display: grid; place-items: center; width: 16px; }
	.cr-ref { grid-column: ref; display: none; color: var(--k-fg-subtle); white-space: nowrap; }
	.cr-ch { grid-column: ch; display: flex; align-items: baseline; gap: 8px; min-width: 0; }
	.cr-tt { font-size: 14px; line-height: 20px; font-weight: 500; letter-spacing: -0.004em; color: var(--k-fg); min-width: 0; overflow-wrap: anywhere; border-radius: 4px; }
	.cr-tt:hover { text-decoration: underline; text-underline-offset: 2px; }
	.cr-tt:focus-visible, .cr-more:focus-visible { outline: 2px solid var(--k-focus); outline-offset: 2px; }
	/* "+N": more changes in the same release, a quiet text control (no box); 44px reach */
	.cr-more { position: relative; flex: none; padding: 0 2px; border: 0; background: none; color: var(--k-fg-subtle); font-variant-numeric: tabular-nums; cursor: pointer; border-radius: 4px; white-space: nowrap; }
	.cr-more::after { content: ''; position: absolute; inset: -12px -8px; }
	.cr-more:hover, .cr.open .cr-more { color: var(--k-fg); text-decoration: underline; text-underline-offset: 2px; }
	.cr-where { display: contents; }
	.cr-app { grid-column: app; font-size: 14px; line-height: 20px; color: var(--k-fg-muted); min-width: 0; overflow-wrap: anywhere; }
	.cr-pl { grid-column: pl; display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; min-width: 0; }
	.cr-tier { display: inline-flex; align-items: center; gap: 4px; white-space: nowrap; }
	.cr-n { color: var(--k-fg-muted); font-variant-numeric: tabular-nums; }
	.cr-sn { grid-column: sn; margin: 0; font-size: 14px; line-height: 20px; color: var(--k-fg-muted); min-width: 0; white-space: nowrap; }
	.cr-ld { font-weight: 500; color: var(--k-fg); }
	.cr-dt { margin-left: 8px; }
	.cr-also { display: inline-grid; vertical-align: -3px; margin-left: 8px; }
	.cr-who { grid-column: who; display: none; align-items: center; gap: 8px; min-width: 0; color: var(--k-fg-muted); white-space: nowrap; }
	/* the age slot holds the row's one quiet action: on hover / focus the action REPLACES the age (the slot is as wide as the button on every row),
	   so it never covers the title, the place or the reason (craft r1 #3, truth r1 #8). Touch: no resting row action; the rollout page holds it (truth r1 #1). */
	.cr-end { grid-column: end; display: grid; justify-items: end; align-items: center; }
	.cr-end > * { grid-area: 1 / 1; }
	.cr-age { color: var(--k-fg-subtle); text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
	.cr-act { display: flex; position: relative; z-index: 1; opacity: 0; pointer-events: none; }
	.cr-act .btn { gap: 8px; }
	@media (hover: hover) and (pointer: fine) {
		.cr:hover .cr-act, .cr:focus-within .cr-act { opacity: 1; pointer-events: auto; }
		.cr:hover .cr-age, .cr:focus-within .cr-age { opacity: 0; }
	}
	@media (hover: none), (pointer: coarse) { .cr-act { display: none; } }
	.cr-cl { grid-column: ch / x; grid-row: 2; min-width: 0; padding-bottom: 8px; }
	@container (min-width: 720px) {
		.cr { padding: 0; display: grid; grid-column: 1 / -1; grid-template-columns: subgrid; }
		.cr-in { grid-column: 1 / -1; grid-template-columns: subgrid; }
	}
	/* BIG cards (>= 1280): the change's #PR in a fixed slot before the title, the author in a column of its own */
	@container (min-width: 1280px) {
		.cr-who { display: flex; }
		.cr-ref { display: block; }
	}
	/* PHONE / narrow card: the change (+N) + age, then app + places, then the state; the +N list under the state */
	@container (max-width: 719px) {
		.cr { padding: 0 12px; }
		.cr-in { grid-template-columns: [mk] 16px [ch] minmax(0, 1fr) [end] auto [x]; column-gap: 12px; row-gap: 4px; padding: 12px 0; align-items: start; }
		.cr-mk { grid-row: 1; padding-top: 2px; }
		.cr-ch { grid-row: 1; }
		.cr-end { grid-row: 1; }
		.cr-where { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; grid-column: ch / x; grid-row: 2; min-width: 0; }
		.cr-app { font-size: 13px; line-height: 20px; }
		.cr-sn { grid-column: ch / x; grid-row: 3; font-size: 13px; line-height: 18px; white-space: normal; }
		.cr-cl { grid-row: 4; padding-bottom: 0; }
	}
</style>
