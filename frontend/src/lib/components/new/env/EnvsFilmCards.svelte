<svelte:options runes={true} />

<script lang="ts">
	/**
	 * ?opt=film2, STAGE CARDS (exp/envs-film). Role: the operator's question "where along Dev → Test → Staging → Prod (and its waves) does
	 * anything need a look, and why?", answered as ONE ROW OF EQUAL CARDS, one per column, in flow order.
	 * Why not the default: its columns had as many rows as their apps (uneven heights), wrapped waves and a dotted canvas ("too messy", Luka
	 * 2026-12-03). Here every card has the SAME five slots at the SAME y: header, a summary line, three app rows, a footer. A short card is
	 * padded with blank slots, so the grid never goes ragged, and a long one folds its rest behind "+N more".
	 * Reuse: `Card` (47px header), `EnvAppRow` (the row of the environment page and the old columns, cause shown), `StatusMark`, the t-* roles.
	 * New by design: only the slot rhythm (fixed slot heights). It borrows its proportions from the rail cards' rows (44px minimum, hairlines).
	 * Layout steps on the page's container width, never the viewport: 1 column, 2, 3 (4 cards: 4), then all in one row from 1800px.
	 * The env colour identity: Card's title is plain text, so the env Chip (+ "Wave N") leads the summary line instead.
	 * Rows are drawn here, not by EnvAppRow (it colours the cause and stacks two lines in narrow boxes; FILM-BAR: one line, no coloured reason):
	 * 16px mark · name · ONE state word in state ink · the cause's subject in muted ("payments-svc"), 44px, a blank slot is plain space.
	 */
	import { ChevronRightOutline } from 'flowbite-svelte-icons';
	import Card from '$lib/components/Card.svelte';
	import StatusMark from '$lib/components/StatusMark.svelte';
	import { href as hrefOf } from '$lib/paths';
	import type { PageProps } from '../pages';
	import Chip from '$lib/components/Chip.svelte';
	import HoldKindMark from '../HoldKindMark.svelte';
	import { envTheme } from '../rollout-view';
	import { causeSubject } from './film2-model';
	import { environmentsPipeline, MARK_OF, type AppLine } from './pipeline';
	import { stageCards, perRow } from './film2-model';

	let { state: hs }: PageProps = $props();
	const cards = $derived(stageCards(environmentsPipeline(hs)));
	const INK = { danger: 'text-danger', held: 'text-held' } as const;
	const WORD_INK: Record<AppLine['look'], string> = { failing: 'text-danger', held: 'text-held', moving: 'text-fg-muted', healthy: 'text-fg-subtle' };
	const wordInk = (l: AppLine) => (l.key === 'rolledBack' ? 'text-warning' : l.look === 'failing' && l.recovered ? 'text-fg-muted' : WORD_INK[l.look]);
</script>

<div class="w-full px-4 py-6 sm:px-6" data-environments-page data-held-amber data-opt="EnvironmentsFilm2">
	<h1 class="sr-only">Environments</h1>
	{#if cards.length}
		<div class="f2-wrap">
			<!-- data-layout="grid": independent stage cards, each its own object (one environment or wave); no list is split across them -->
			<ol class="f2-grid" data-layout="grid" style="--mid:{perRow(cards.length, 'mid')};--wide:{perRow(cards.length, 'wide')}" data-f2-grid>
				{#each cards as c (c.key)}
					<li class="f2-li" data-stage-card={c.key}>
						<Card title={c.title} titleHref={hrefOf(c.href)} padded={false} class="h-full">
							<div class="f2-body">
								<p class="f2-sum t-meta tabular-nums" data-f2-summary><span class="f2-place"><Chip role="env" theme={envTheme(c.tier)} label={c.tier} wide />{#if c.wave}<span class="text-fg-muted">Wave {c.wave}</span>{/if}</span><span class="f2-sum-t">
									{#if c.allHealthy}<span class="text-fg-subtle">Nothing needs a look</span>
									{:else}{#each c.summary as part, j (part.text)}{#if j}<span class="text-fg-subtle">{' · '}</span>{/if}<span class={part.ink ? INK[part.ink] : 'text-fg-muted'}>{part.text}</span>{/each}{/if}</span>
								</p>
								{#each c.slots as s, i (i)}
									<div class="f2-slot" class:f2-blank={!s} data-f2-slot={i}>{#if s}
										<a class="f2-row" href={hrefOf(s.href)} data-env-app={s.app} data-state-key={s.key}>
											<span class="f2-mark"><StatusMark state={MARK_OF[s.key]} recovered={s.recovered} label={s.word} /></span>
											<span class="f2-name t-ui">{s.app}</span>
											<span class="f2-word t-ui-sm {wordInk(s)}" data-word>{s.word}</span>
											{#if causeSubject(s)}<span class="f2-cause t-ui-sm text-fg-muted">{#if s.causeKind}<HoldKindMark kind={s.causeKind} />{/if}<span>{causeSubject(s)}</span></span>{/if}
										</a>
									{/if}</div>
								{/each}
								<div class="f2-foot t-ui-sm" data-f2-foot>
									<a class="f2-healthy tabular-nums" class:f2-none={!c.healthy} href={hrefOf(c.healthyHref)} data-f2-healthy>{#if c.healthy}<StatusMark state="newest" /><span>{c.healthy} healthy</span><ChevronRightOutline class="h-3 w-3" aria-hidden="true" />{/if}</a>
									{#if c.more}<a class="f2-more tabular-nums" href={hrefOf(c.href)} data-f2-more>+{c.more} more</a>{/if}
								</div>
							</div>
						</Card>
					</li>
				{/each}
			</ol>
		</div>
	{:else}
		<p class="t-ui-sm text-fg-subtle">No environments yet</p>
	{/if}
</div>

<style>
	.f2-wrap { container: f2 / inline-size; }
	.f2-grid { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; margin: 0; padding: 0; list-style: none; }
	.f2-li { min-width: 0; display: flex; }
	.f2-li > :global(section) { width: 100%; }
	@container f2 (min-width: 640px) { .f2-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
	@container f2 (min-width: 1024px) { .f2-grid { grid-template-columns: repeat(var(--mid), minmax(0, 1fr)); } }
	@container f2 (min-width: 1800px) { .f2-grid { grid-template-columns: repeat(var(--wide), minmax(0, 1fr)); } }

	.f2-body { container: envrows / inline-size; display: flex; flex-direction: column; }
	/* the same two-line summary in every card (place, then counts) so the slots below start at one y */
	.f2-sum { height: 64px; margin: 0; padding: 0 16px; display: flex; flex-direction: column; justify-content: center; align-items: flex-start; gap: 4px; }
	.f2-sum > span { display: block; }
	.f2-place { display: flex !important; align-items: center; gap: 8px; white-space: nowrap; }
	.f2-sum-t { line-height: 16px; }
	/* a slot is 44px of one row; a blank one is plain space (no divider, no hover) */
	.f2-slot { min-height: var(--f2-slot, 45px); border-top: 1px solid var(--k-line-subtle); }
	.f2-slot.f2-blank { border-top-color: transparent; }
	.f2-row { display: flex; align-items: center; flex-wrap: wrap; column-gap: 8px; row-gap: 2px; min-height: 44px; padding: 8px 16px; color: var(--k-fg); }
	.f2-row:hover { background: var(--k-hover); }
	.f2-row:focus-visible { outline: 2px solid var(--focus-ring-color); outline-offset: -2px; }
	.f2-mark { display: inline-flex; flex: none; }
	.f2-name { overflow-wrap: anywhere; }
	.f2-word { flex: none; }
	.f2-cause { display: inline-flex; align-items: center; gap: 4px; min-width: 0; overflow-wrap: anywhere; }
	/* one column (phone): cards are not compared side by side, so blank slots are dropped */
	@container f2 (max-width: 639px) { .f2-blank { display: none; } }
	.f2-foot { height: 44px; padding: 0 12px; display: flex; align-items: center; justify-content: space-between; gap: 8px; border-top: 1px solid var(--k-line-subtle); }
	.f2-more, .f2-healthy { display: inline-flex; align-items: center; gap: 6px; min-height: 44px; color: var(--k-fg-muted); }
	.f2-healthy { gap: 8px; }
	.f2-more { padding-right: 4px; }
	.f2-more:hover, .f2-healthy:hover { color: var(--k-fg); }
</style>
