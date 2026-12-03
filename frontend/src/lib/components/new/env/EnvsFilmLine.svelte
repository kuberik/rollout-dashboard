<svelte:options runes={true} />

<script lang="ts">
	/**
	 * ENVIRONMENTS, THE STAGE LINE + ONE LIST (?opt=film, exp/envs-film; the lead after design review round 1, Luka 2026-12-03: the default is
	 * "too messy": calm and order are hard requirements). Two Cards, one column at every width:
	 *   1. "Pipeline": the landing film's stage line (film5.js `progressPanel`, frame fw-5.5) at product scale. Env chips on one hairline, Prod's
	 *      waves under one Prod chip; below it EQUAL nodes on ONE grid (one per column): a 16px StatusMark and ONE word or count. Role: where along
	 *      Dev → Prod does anything need a look. Why no existing component fits: the default page's columns grow with their rows (the ragged
	 *      heights Luka named); a node here never grows. Borrows the film's node proportions and the Card/Chip/StatusMark grammar.
	 *   2. "Needs a look": ONE list, ONE row per app on its worst state (like Home), worst first. A row = [16px mark] name · version, then the
	 *      state unit [word][kind mark] cause, then the places it needs a look in as env chips. The rows share tracks sized to their content
	 *      (subgrid), so nothing is a fixed rail and nothing floats far right. Failing, held and rolled-back apps are never folded; only
	 *      in-progress rows fold, to one "+N in progress" row that opens in place. Reference: Home's app rows and the rollout ledger row (EnvAppRow).
	 * Held is AMBER here (held-amber.css, AD r1); the product's shared held tone is orange and is not changed.
	 */
	import { GridOutline, ChevronDoubleRightOutline, ExclamationCircleOutline, UndoOutline, PauseOutline } from 'flowbite-svelte-icons';
	import Card from '$lib/components/Card.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import StatusMark from '$lib/components/StatusMark.svelte';
	import { href as hrefOf } from '$lib/paths';
	import { envTheme } from '../rollout-view';
	import HoldKindMark from '../HoldKindMark.svelte';
	import { placeHolds, failureReason, type TierKey } from '../data';
	import { environmentsPipeline, MARK_OF } from './pipeline';
	import { stripNodes, stripStages, lookRows, splitRows, foldWord, appRollup, placeChips, placeName, type LookRow, type Place } from './film3-model';
	import type { PageProps } from '../pages';
	import './held-amber.css';

	let { state: hs }: PageProps = $props();
	const P = $derived(environmentsPipeline(hs));
	const nodes = $derived(stripNodes(P));
	const stages = $derived(stripStages(P));
	/* the build a hold keeps back at a place (data.ts PlaceHold.heldBuilds): the one `here` first; null when the data names none */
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
	const hasWaves = $derived(P.waves > 0);
	const INK = { danger: 'text-danger', held: 'text-held', warning: 'text-warning' } as const;
	const wordInk = (r: LookRow): string => (r.line.key === 'rolledBack' ? 'text-warning' : r.line.look === 'failing' ? (r.line.recovered ? 'text-fg-muted' : 'text-danger') : r.line.look === 'held' ? 'text-held' : 'text-fg-muted');
	const placeTitle = (ps: Place[]) => ps.map(placeName).join(', ');
</script>

<div class="f3 w-full px-4 py-6 sm:px-6" data-environments-page data-held-amber data-opt="EnvironmentsFilmLine">
	<h1 class="sr-only">Environments</h1>
	{#if P.empty}
		<div class="empty" data-list-empty>
			<GridOutline class="h-5 w-5 text-fg-disabled" aria-hidden="true" />
			<p class="t-ui text-fg">No environments yet</p>
			<p class="t-meta text-fg-subtle">A rollout deployed to an environment shows up here.</p>
		</div>
	{:else}
		<div class="stack">
			<Card icon={ChevronDoubleRightOutline} title="Pipeline" padded={false}>
				<div class="line" data-pipeline style="--n:{nodes.length}">
					<div class="head" aria-hidden="true">
						{#each stages as s (s.tier)}
							<div class="stage" style="grid-column: span {s.span}">
								<Chip role="env" theme={envTheme(s.tier)} label={s.tier} wide />
								<span class="rule"></span>
							</div>
						{/each}
					</div>
					{#if hasWaves}
						<div class="waves" aria-hidden="true">
							{#each nodes as n (n.key)}<span class="t-ui-sm text-fg-muted">{n.wave ? `Wave ${n.wave}` : ''}</span>{/each}
						</div>
					{/if}
					<!-- data-layout="grid": each node is a different environment (its own object, equal fr tracks), not one list split in columns -->
					<ol class="nodes" data-layout="grid">
						{#each nodes as n (n.key)}
							<li class="cell" data-node={n.key}>
								<a class="node" href={hrefOf(n.href)}>
									<span class="tag"><Chip role="env" theme={envTheme(n.tier)} label={n.tier} wide />{#if n.wave}<span class="t-ui-sm text-fg-muted">Wave {n.wave}</span>{/if}</span>
									<span class="state">
										{#if n.mark}<StatusMark state={n.mark} label={n.line} />{:else}<span class="none" aria-hidden="true"></span>{/if}
										<span class="t-ui-sm tabular-nums {n.ink ? INK[n.ink] : n.mark === 'passed' || !n.mark ? 'text-fg-subtle' : 'text-fg-muted'}" data-node-line>{n.line}</span>
									</span>
								</a>
							</li>
						{/each}
					</ol>
				</div>
			</Card>

			<Card icon={ExclamationCircleOutline} title="Needs a look" padded={false}>
				{#snippet rollup()}
					{#if rollupParts.length}
						<span class="t-meta tabular-nums" data-look-rollup>
							{#each rollupParts as part, j (part.text)}{#if j}<span class="text-fg-subtle">{' · '}</span>{/if}<span class={part.ink ? INK[part.ink] : ''}>{part.text}</span>{/each}
						</span>
					{/if}
				{/snippet}
				{#if rows.length}
					<div class="lw"><ul class="list" data-look-list>
						{#each shown as r (r.app)}
							{@const pc = placeChips(r.places, 1)}
							<!-- density pass (coordinator, after AD r1): the row draws the ONE place its word and cause speak for; the other places ride in the single muted +N -->
							<li class="row" data-look-row={r.app} data-state-key={r.line.key}>
								<a class="ra" href={hrefOf(r.href)}>
									<span class="m" title={r.line.word}>
										{#if r.line.key === 'paused'}<span class="own own-paused" role="img" aria-label={r.line.word}><PauseOutline class="h-3 w-3" aria-hidden="true" /></span>
										{:else if r.line.key === 'rolledBack'}<span class="own own-rb" role="img" aria-label={r.line.word}><UndoOutline class="h-2.5 w-2.5" aria-hidden="true" /></span>
										{:else}<StatusMark state={MARK_OF[r.line.key]} recovered={r.line.recovered} label={r.line.word} />{/if}
									</span>
									<span class="nm"><span class="t-ui">{r.app}</span>{#if r.version && r.versionHeld}<span class="ver t-code-sm text-fg-subtle" title="The build held back">{r.version}</span>{/if}<!-- density pass: only the HELD build is named on the row (the fact the hold is about); the running build is on the app page --></span>
									<span class="sub">
										<span class="st">
											<span class="t-ui-sm {wordInk(r)}" data-word>{r.line.word}</span>
											{#if r.cause || r.reason}<span class="cs t-ui-sm text-fg-muted" data-cause>{#if r.cause && r.causeKind}<HoldKindMark kind={r.causeKind} />{/if}<span>{r.cause ?? r.reason}</span></span>{/if}
											{#if r.others.length}<span class="t-ui-sm text-fg-subtle tabular-nums" title="Also: {r.others.join(', ')}{pc.more.length ? ` · also in ${placeTitle(pc.more)}` : ''}" data-others>+{r.others.length}</span>{/if}
										</span>
										<span class="pl">
											{#each pc.shown as p (p.key)}
												<span class="pc"><Chip role="env" theme={envTheme(p.tier)} label={p.tier} wide />{#if p.wave}<span class="t-ui-sm text-fg-muted">Wave {p.wave}</span>{/if}</span>
											{/each}
											{#if pc.more.length && !r.others.length}<span class="t-ui-sm text-fg-subtle tabular-nums" title={placeTitle(pc.more)}>+{pc.more.length}</span>{/if}
										</span>
									</span>
								</a>
							</li>
						{/each}
						{#if !opened && split.folded.length}
							<li class="foldrow"><button type="button" class="fold t-ui-sm text-fg-muted" onclick={() => (opened = true)} data-look-more={split.folded.length}><span class="tabular-nums">{foldWord(split.folded)}</span></button></li>
						{/if}
					</ul></div>
				{:else}
					<p class="quiet t-ui-sm text-fg-subtle" data-look-empty>Nothing needs a look</p>
				{/if}
			</Card>
		</div>
	{/if}
</div>

<style>
	.stack { display: flex; flex-direction: column; gap: 16px; }
	.empty { display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 48px 16px; text-align: center; }

	/* the line: one grid, N equal tracks; head and wave rows span the same tracks as the nodes */
	.line { container: f3line / inline-size; padding: 16px; display: grid; gap: 12px; }
	.head, .waves, .nodes { display: grid; grid-template-columns: repeat(var(--n), minmax(0, 1fr)); column-gap: 16px; }
	.nodes { list-style: none; margin: 0; padding: 0; }
	.stage { display: flex; align-items: center; gap: 12px; min-width: 0; }
	.rule { flex: 1 1 auto; height: 1px; background: var(--k-line); }
	.node { display: flex; flex-direction: column; justify-content: center; gap: 4px; height: 100%; min-height: 44px; padding: 12px; border: 1px solid var(--k-line); border-radius: 8px; color: var(--k-fg); }
	.node:hover { background: var(--k-hover); }
	.node:focus-visible { outline: 2px solid var(--focus-ring-color); outline-offset: 2px; }
	.state { display: inline-flex; align-items: center; gap: 8px; min-width: 0; }
	.none { width: 16px; height: 16px; border-radius: 999px; border: 1px dashed var(--k-fg-subtle); flex: none; }
	.tag { display: none; align-items: center; gap: 8px; }
	/* phone: a grid of the same nodes; each carries its own env chip, the hairline head goes */
	@container f3line (max-width: 719px) {
		.head, .waves { display: none; }
		.nodes { grid-template-columns: repeat(3, minmax(0, 1fr)); row-gap: 12px; column-gap: 12px; }
		.tag { display: inline-flex; }
		.node { gap: 8px; }
	}
	@container f3line (max-width: 479px) { .nodes { grid-template-columns: repeat(2, minmax(0, 1fr)); } }

	/* the list: ONE grid whose tracks are sized by the rows' content (subgrid): edge · mark · name+build · state unit · places · edge. No fixed px rail. */
	.lw { container: f3list / inline-size; }
	.list { display: grid; grid-template-columns: 4px 16px auto auto minmax(0, 1fr) 4px; column-gap: 12px; list-style: none; margin: 0; padding: 0; }
	.row, .ra { display: grid; grid-template-columns: subgrid; grid-column: 1 / -1; }
	.row + .row { border-top: 1px solid var(--k-line-subtle); }
	.sub { display: contents; }
	.ra { align-items: center; min-height: 44px; padding: 12px 0; color: var(--k-fg); }
	.ra:hover { background: var(--k-hover); }
	.ra:focus-visible { outline: 2px solid var(--focus-ring-color); outline-offset: -2px; }
	.m { grid-column: 2; display: inline-flex; }
	.nm { grid-column: 3; display: flex; align-items: baseline; gap: 8px; min-width: 0; }
	.nm > :first-child { overflow-wrap: anywhere; }
	.ver { white-space: nowrap; }
	.st { grid-column: 4; display: flex; align-items: center; gap: 8px; min-width: 0; }
	.cs { display: inline-flex; align-items: center; gap: 4px; }
	.pl { grid-column: 5; display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; min-width: 0; }
	.pc { display: inline-flex; align-items: center; gap: 6px; }
	.foldrow { grid-column: 1 / -1; border-top: 1px solid var(--k-line-subtle); }
	.fold { display: flex; align-items: center; min-height: 44px; width: 100%; padding: 0 16px 0 44px; text-align: left; }
	.fold:hover { background: var(--k-hover); }
	/* the marks StatusMark does not own: the same 16px circle, a 1px line and a 10px glyph (EnvAppRow's) */
	.own { display: inline-flex; align-items: center; justify-content: center; width: 16px; height: 16px; border-radius: 999px; border: 1px solid var(--k-fg-subtle); color: var(--k-fg-muted); }
	.own-rb { border-color: var(--k-warning-line); color: var(--k-warning-fg); background: var(--k-warning-tint); }
	/* phone: name · build on line one (whole, never cut); the state unit and the places go under it */
	@container f3list (max-width: 639px) {
		.list { grid-template-columns: 4px 16px minmax(0, 1fr) 4px; }
		.m { grid-row: 1; align-self: start; padding-top: 2px; }
		.nm { grid-column: 3; flex-wrap: wrap; }
		.sub { display: flex; grid-column: 3; grid-row: 2; flex-wrap: wrap; align-items: center; gap: 4px 12px; margin-top: 4px; min-width: 0; }
		.st, .pl { grid-column: auto; flex-wrap: wrap; }
	}
	.quiet { padding: 16px; }
</style>
