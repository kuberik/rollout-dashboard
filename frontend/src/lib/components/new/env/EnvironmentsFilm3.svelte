<svelte:options runes={true} />

<script lang="ts">
	/**
	 * ENVIRONMENTS, LINE + ONE LIST (?opt=film3, exp/envs-film; Luka 2026-12-03: the default is "too messy": calm and order are hard requirements).
	 * Two Cards, one column at every width:
	 *   1. "Pipeline": the landing film's stage line (film5.js `progressPanel`, frame fw-5.5) at product scale. Env chips sit on one hairline,
	 *      Prod's waves under one Prod chip; below it EQUAL nodes on ONE grid (one per column), each a StatusMark of its worst state and ONE line
	 *      ("3 failing" in ink, else "20 healthy" muted). Role: where along Dev → Prod does anything need a look. Why no existing component fits:
	 *      the default page's columns grow with their rows (the ragged heights Luka named); a node here never grows. Borrows the film's node
	 *      proportions and the Card/Chip/StatusMark grammar. On a phone the line becomes a grid of the same nodes (each node is a different
	 *      environment, so no list is split) and each node carries its own env chip.
	 *   2. "Needs a look": ONE list grouped by cause (film3-model.ts `lookGroups`), group header = title · count (the dot section header's
	 *      grammar, here the hold's own kind mark in place of a dot); a row = mark · app · env chips (+ wave / region) · build, on four aligned
	 *      tracks. Reference: the rollout ledger row (EnvAppRow) and Home's section headers.
	 */
	import { GridOutline, ChevronDoubleRightOutline, ExclamationCircleOutline } from 'flowbite-svelte-icons';
	import Card from '$lib/components/Card.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import StatusMark from '$lib/components/StatusMark.svelte';
	import { href as hrefOf } from '$lib/paths';
	import { envTheme } from '../rollout-view';
	import HoldKindMark from '../HoldKindMark.svelte';
	import { environmentsPipeline, MARK_OF } from './pipeline';
	import { stripNodes, stripStages, lookGroups } from './film3-model';
	import type { PageProps } from '../pages';

	let { state: hs }: PageProps = $props();
	const P = $derived(environmentsPipeline(hs));
	const nodes = $derived(stripNodes(P));
	const stages = $derived(stripStages(P));
	const groups = $derived(lookGroups(P));
	let openMoving = $state(false);
	const hasWaves = $derived(P.waves > 0);
	const INK = { danger: 'text-danger', held: 'text-held', warning: 'text-warning' } as const;
</script>

<div class="f3 w-full px-4 py-6 sm:px-6" data-environments-page data-opt="EnvironmentsFilm3">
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
					<ol class="nodes">
						{#each nodes as n (n.key)}
							<li class="cell" data-node={n.key}>
								<a class="node" href={hrefOf(n.href)}>
									<span class="tag"><Chip role="env" theme={envTheme(n.tier)} label={n.tier} wide />{#if n.wave}<span class="t-ui-sm text-fg-muted">Wave {n.wave}</span>{/if}</span>
									<span class="state">
										{#if n.mark}<StatusMark state={n.mark} label={n.line} />{:else}<span class="none" aria-hidden="true"></span>{/if}
										<span class="t-ui-sm tabular-nums {n.ink ? INK[n.ink] : n.mark === 'newest' || !n.mark ? 'text-fg-subtle' : 'text-fg-muted'}" data-node-line>{n.line}</span>
									</span>
								</a>
							</li>
						{/each}
					</ol>
				</div>
			</Card>

			<Card icon={ExclamationCircleOutline} title="Needs a look" padded={false}>
				{#snippet rollup()}
					{#if P.rollup.length}
						<span class="t-meta tabular-nums" data-look-rollup>
							{#each P.rollup as part, j (part.text)}{#if j}<span class="text-fg-subtle">{' · '}</span>{/if}<span class={part.ink ? INK[part.ink] : ''}>{part.text}</span>{/each}
						</span>
					{/if}
				{/snippet}
				{#if groups.length}
					<div class="list" data-look-list>
						{#each groups as g (g.key)}
							<section class="grp" data-group={g.key}>
								<h2 class="gh t-ui-sm text-fg-muted">
									{#if g.causeKind}<HoldKindMark kind={g.causeKind} />{/if}<span>{g.title}</span><span class="gc tabular-nums text-fg-muted">{g.rows.length}</span>
								</h2>
								{#if g.kind === 'moving' && !openMoving}
									<button type="button" class="fold t-ui-sm text-fg-muted" onclick={() => (openMoving = true)} data-look-more={g.rows.length}><span class="tabular-nums">+{g.rows.length} {g.title.toLowerCase()}</span></button>
								{:else}
								<ul>
									{#each g.rows as r (r.app)}
										<li class="row" data-look-row={r.app} data-state-key={r.line.key}>
											<a class="ra" href={hrefOf(r.href)}>
												<span class="m"><StatusMark state={MARK_OF[r.line.key]} recovered={r.line.recovered} label={r.line.word} /></span>
												<span class="nm t-ui">{r.app}{#if g.kind === 'moving' && g.title === 'In progress'}<span class="wd t-ui-sm text-fg-muted">· {r.line.word}</span>{/if}</span>
												<span class="pl">
													{#each r.places as p (p.key)}
														<span class="pc"><Chip role="env" theme={envTheme(p.tier)} label={p.tier} wide />{#if p.wave}<span class="t-ui-sm text-fg-muted">Wave {p.wave}</span>{/if}{#if p.regions.length}<span class="t-code-sm text-fg-muted">{p.regions.join(' · ')}</span>{/if}</span>
													{/each}
												</span>
												<span class="ver t-code-sm text-fg-subtle">{r.version ?? ''}</span>
											</a>
										</li>
									{/each}
								</ul>
								{/if}
							</section>
						{/each}
					</div>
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
	.node { display: flex; flex-direction: column; justify-content: center; gap: 4px; height: 100%; min-height: 56px; padding: 12px; border: 1px solid var(--k-line); border-radius: 8px; color: var(--k-fg); }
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

	/* the list: group header, then rows on one set of tracks (mark · app · places · build) */
	.list { container: f3list / inline-size; display: flex; flex-direction: column; }
	.grp + .grp { border-top: 1px solid var(--k-line-subtle); }
	.gh { display: flex; align-items: center; margin: 0; padding: 12px 16px 4px; font-weight: inherit; }
	.gc { margin-left: 8px; }
	ul { list-style: none; margin: 0; padding: 0; }
	.row + .row { border-top: 1px solid var(--k-line-subtle); }
	.ra { display: grid; grid-template-columns: 16px minmax(0, 1fr) auto; grid-template-areas: 'm nm pl'; column-gap: 12px; align-items: center; min-height: 44px; padding: 12px 16px; color: var(--k-fg); }
	.ra:hover { background: var(--k-hover); }
	.ra:focus-visible { outline: 2px solid var(--focus-ring-color); outline-offset: -2px; }
	.m { grid-area: m; display: inline-flex; }
	.wd { margin-left: 6px; }
	.nm { grid-area: nm; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.pl { grid-area: pl; display: flex; flex-wrap: nowrap; gap: 12px; }
	.pc { display: inline-flex; align-items: center; gap: 6px; }
	.ver { grid-area: ver; white-space: nowrap; display: none; }
	.fold { display: flex; align-items: center; min-height: 44px; width: 100%; padding: 0 16px 0 44px; text-align: left; border-top: 1px solid var(--k-line-subtle); }
	.fold:hover { background: var(--k-hover); }
	.quiet { padding: 16px; }
	@container f3list (min-width: 640px) {
		.ra { grid-template-columns: 16px minmax(0, 2fr) minmax(0, 3fr) 112px; grid-template-areas: 'm nm pl ver'; column-gap: 16px; }
		.ver { display: block; text-align: right; }
	}
</style>
