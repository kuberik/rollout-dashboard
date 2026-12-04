<svelte:options runes={true} />

<script lang="ts">
	/**
	 * "NEEDS A LOOK", THE ONE LIST under the stage drawing on ?opt=e1 / ?opt=e2 (exp/envs-r8). The ?opt=film list (EnvsFilmLine), with
	 * life: each row leads with the APP GLYPH (identity, as /apps and Home draw an app) and the state is a mark + neutral word unit
	 * ([mark] Failing · cause), FILM-BAR §5a: no coloured text. ONE row per app on its worst state (film3-model `lookRows`), worst first;
	 * failing, held and rolled-back rows never fold, only in-progress rows fold to one "+N in progress" row that opens in place.
	 * Role: name WHICH apps the stage drawing marks. Why nothing fits: EnvsFilmLine owns its list inline (kept for comparison, untouched).
	 */
	import { ExclamationCircleOutline, UndoOutline, PauseOutline } from 'flowbite-svelte-icons';
	import Card from '$lib/components/Card.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import StatusMark from '$lib/components/StatusMark.svelte';
	import AppGlyph from '$lib/components/AppGlyph.svelte';
	import { href as hrefOf } from '$lib/paths';
	import { envTheme } from '../rollout-view';
	import HoldKindMark from '../HoldKindMark.svelte';
	import { placeHolds, failureReason, settledCause, type HomeState, type TierKey } from '../data';
	import { MARK_OF, type Pipeline } from './pipeline';
	import { lookRows, splitRows, foldWord, appRollup, placeChips, placeName, tierChips, type LookRow, type Place } from './film3-model';

	let { P, hs, compact = false }: {
		P: Pipeline; hs: HomeState;
		/**
		 * envs-r8 round 2 (?opt=e2; coordinator: trim toward the film's 25-50 text items): rows of one state sit under ONE group label
		 * ("3 failing") instead of each repeating the word, and the card drops its rollup (the labels are it); a row in several places
		 * says "2 places" (the places in its title) instead of a chip each; the wave rides in the chip's title (the drawing shows waves).
		 * Failing, held and rolled-back rows still never fold, and every row still names its cause.
		 */
		compact?: boolean;
	} = $props();
	const heldBuild = (app: string, tier: TierKey, wave: number | null): string | null => {
		const p = placeHolds(app, hs).find((x) => x.tier === tier && (!wave || (x.wave?.wave ?? 1) === wave) && (x.holdReason === 'rule' || x.holdReason === 'approval') && x.heldBuilds.length);
		return p ? (p.heldBuilds.find((b) => b.here) ?? p.heldBuilds[0]).build : null;
	};
	const reason = (href: string): string | null => { const r = failureReason({ group: 'failed', href }); return (r?.short && !/^(failing|recovered)$/.test(r.short) ? r.short : r?.phrase) || null; };
	const rows = $derived(lookRows(P, { heldBuild, reason }));
	const split = $derived(splitRows(rows));
	const rollupParts = $derived(appRollup(rows));
	let opened = $state(false);
	const shown = $derived(opened ? rows : split.shown);
	const wordInk = (r: LookRow): string => (r.line.look === 'moving' || (r.line.look === 'failing' && r.line.recovered) ? 'text-fg-muted' : 'text-fg');
	const placeTitle = (ps: Place[]) => ps.map(placeName).join(', ');
	/* compact: a group label opens each run of rows that share a state word */
	const groupHead = (i: number): string | null => {
		if (!compact) return null;
		const w = shown[i].line.word;
		if (i > 0 && shown[i - 1].line.word === w) return null;
		/* the state's ONE word; its count is said once, by the stage tallies above (AD r2: one fact, once) */
		return w;
	};
</script>

<Card icon={ExclamationCircleOutline} title="Needs a look" padded={false}>
	{#snippet rollup()}
		{#if rollupParts.length && !compact}
			<span class="t-meta tabular-nums" data-look-rollup>
				{#each rollupParts as part, j (part.text)}{#if j}<span class="text-fg-subtle">{' · '}</span>{/if}<span class="text-fg-muted">{part.text}</span>{/each}
			</span>
		{/if}
	{/snippet}
	{#if rows.length}
		<div class="lw"><ul class="list" class:compact data-look-list>
			{#each shown as r, i (r.app)}
				{@const head = groupHead(i)}
				{#if head}<li class="gh" data-look-group={r.line.key}><span class="t-ui-sm text-fg-muted">{head}</span></li>{/if}
				{@const why = r.cause ?? r.reason ?? (compact && (r.line.key === 'rolledBack' || r.line.key === 'paused') ? settledCause(r.href) : null)}
				{@const tiers = compact ? tierChips(r) : []}
				{@const pc = placeChips(r.places, Math.min(3, Math.max(1, r.lead ?? 1)))}<!-- every place the row's word is true of (up to 3), so a stage's tally is traceable to rows (AD r1) -->
				<li class="row" data-look-row={r.app} data-state-key={r.line.key}>
					<a class="ra" href={hrefOf(r.href)}>
						<span class="g"><AppGlyph name={r.app} size={20} /></span>
						<span class="nm"><span class="t-ui" title={compact && r.version && r.versionHeld ? `Holds back ${r.version}` : undefined}>{r.app}</span>{#if r.version && r.versionHeld && !compact}<span class="ver t-code-sm text-fg-subtle" title="The build held back">{r.version}</span>{/if}</span>
						<span class="sub">
							<span class="st">
								<span class="m" title={r.line.word}>
									{#if r.line.key === 'paused'}<span class="own" role="img" aria-label={r.line.word}><PauseOutline class="h-3 w-3" aria-hidden="true" /></span>
									{:else if r.line.key === 'rolledBack'}<span class="own own-rb" role="img" aria-label={r.line.word}><UndoOutline class="h-2.5 w-2.5" aria-hidden="true" /></span>
									{:else}<StatusMark state={MARK_OF[r.line.key]} recovered={r.line.recovered} label={r.line.word} />{/if}
								</span>
								{#if !compact}<span class="t-ui-sm {wordInk(r)}" data-word>{r.line.word}</span>{/if}
								{#if why}<span class="cs t-ui-sm text-fg-muted" data-cause>{#if r.cause && r.causeKind}<HoldKindMark kind={r.causeKind} />{/if}<span>{why}</span></span>{/if}
								{#if r.others.length}<span class="t-ui-sm text-fg-subtle tabular-nums" title="Also: {r.others.join(', ')}{pc.more.length ? ` · also in ${placeTitle(pc.more)}` : ''}" data-others>+{r.others.length}</span>{/if}
							</span>
							<span class="pl">
								{#if compact}
									<!-- AD r2: every environment the row needs a look in is a visible chip (Prod's holds are traceable), one per tier, its waves in the title -->
									{#each tiers as t (t.tier)}<span class="pc" title={t.title} data-tier-chip={t.tier} data-differs={t.differs ? '' : undefined}>{#if t.differs && t.state}<span class="cm">{#if t.state === 'rolledBack'}<span class="own own-rb" role="img" aria-label={t.title}><UndoOutline class="h-2.5 w-2.5" aria-hidden="true" /></span>{:else}<StatusMark state={MARK_OF[t.state]} label={t.title} />{/if}</span>{/if}<Chip role="env" theme={envTheme(t.tier)} label={t.tier} wide /></span>{/each}
								{:else}
									{#each pc.shown as p (p.key)}
										<span class="pc"><Chip role="env" theme={envTheme(p.tier)} label={p.tier} wide />{#if p.wave}<span class="t-ui-sm text-fg-subtle">Wave {p.wave}</span>{/if}</span>
									{/each}
								{/if}
								{#if !compact && pc.more.length && !r.others.length}<span class="t-ui-sm text-fg-subtle tabular-nums" title={placeTitle(pc.more)}>+{pc.more.length}</span>{/if}
							</span>
						</span>
					</a>
				</li>
			{/each}
			{#if !opened && split.folded.length}
				<li class="foldrow"><button type="button" class="fold t-ui-sm text-fg-muted" onclick={() => (opened = true)} title="Apps are counted once, on their worst state" data-look-more={split.folded.length}><span class="tabular-nums">{foldWord(split.folded)}</span></button></li>
			{/if}
		</ul></div>
	{:else}
		<p class="quiet t-ui-sm text-fg-subtle" data-look-empty>Nothing needs a look</p>
	{/if}
</Card>

<style>
	/* ONE grid whose tracks are sized by the rows' content (subgrid): edge · glyph · name+build · state unit · places · edge. No fixed rail. */
	.lw { container: looklist / inline-size; }
	.list { display: grid; grid-template-columns: 4px 20px auto auto minmax(0, 1fr) 4px; column-gap: 12px; list-style: none; margin: 0; padding: 0; }
	.row, .ra { display: grid; grid-template-columns: subgrid; grid-column: 1 / -1; }
	.row + .row { border-top: 1px solid var(--k-line-subtle); }
	.sub { display: contents; }
	.ra { align-items: center; min-height: 48px; padding: 12px 0; color: var(--k-fg); }
	.ra:hover { background: var(--k-hover); }
	.ra:focus-visible { outline: 2px solid var(--focus-ring-color); outline-offset: -2px; }
	.g { grid-column: 2; display: inline-flex; }
	.nm { grid-column: 3; display: flex; align-items: baseline; gap: 8px; min-width: 0; padding-right: 12px; }
	.nm > :first-child { overflow-wrap: anywhere; }
	.ver { white-space: nowrap; }
	.st { grid-column: 4; display: flex; align-items: center; gap: 8px; min-width: 0; padding-right: 12px; }
	.m { display: inline-flex; flex: none; }
	.cs { display: inline-flex; align-items: center; gap: 4px; }
	.pl { grid-column: 5; display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; min-width: 0; }
	.pc { display: inline-flex; align-items: center; gap: 6px; }
	.cm { display: inline-flex; flex: none; }
	/* compact: a group label, on the name's track, as quiet as a meta line */
	.gh { grid-column: 1 / -1; padding: 8px 16px 0 48px; min-height: 28px; display: flex; align-items: center; }
	.gh + .row { border-top: 0; }
	.row + .gh { border-top: 1px solid var(--k-line-subtle); }
	/* compact (AD r2 + coordinator): the chips sit right after the cause; the width a wide screen adds is shared between the name track
	   and the space after the chips (both fr), so the row's facts spread with the screen and the cause never floats far from its places */
	.list.compact { grid-template-columns: 4px 20px minmax(max-content, 1fr) max-content minmax(0, 3fr) 4px; }
	@container looklist (max-width: 639px) { .list.compact { grid-template-columns: 4px 20px minmax(0, 1fr) 4px; } }
	.foldrow { grid-column: 1 / -1; border-top: 1px solid var(--k-line-subtle); }
	.fold { display: flex; align-items: center; min-height: 44px; width: 100%; padding: 0 16px 0 48px; text-align: left; }
	.fold:hover { background: var(--k-hover); }
	.own { display: inline-flex; align-items: center; justify-content: center; width: 16px; height: 16px; border-radius: 999px; border: 1px solid var(--k-fg-subtle); color: var(--k-fg-muted); }
	.own-rb { border-color: var(--k-warning-line); color: var(--k-warning-fg); background: var(--k-warning-tint); }
	/* phone: glyph · name on line one (whole, never cut); the state unit and the place under it */
	@container looklist (max-width: 639px) {
		.list { grid-template-columns: 4px 20px minmax(0, 1fr) 4px; }
		.g { grid-row: 1; align-self: start; }
		.nm { grid-column: 3; flex-wrap: wrap; padding-right: 0; }
		.sub { display: flex; grid-column: 3; grid-row: 2; flex-wrap: wrap; align-items: center; gap: 4px 12px; margin-top: 6px; min-width: 0; }
		.st, .pl { grid-column: auto; flex-wrap: wrap; padding-right: 0; }
	}
	.quiet { padding: 16px; }
</style>
