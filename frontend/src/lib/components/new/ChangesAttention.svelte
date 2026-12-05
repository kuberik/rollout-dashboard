<svelte:options runes={true} />

<script lang="ts">
	/**
	 * CHANGES · ATTENTION (changes-improve r1, N1). ROLE: what needs me on /changes: my failing changes and the approvals I can give.
	 * REFERENCE: Home's Attention list (one titled Card, one 48px row per item, the film's Gates "Release approval" moment) and the In flight card
	 * below it on this page (mark · glyph · title, meta under or beside, 12px word + age). It replaces the grid of 2-column AttentionCards, which drew
	 * a 32-40px figure ("1 of 9 prod regions"), 18px titles and 21px app names, and five near-identical atlas-deep cards before Your changes.
	 * WHY NOT AttentionCard row: its row form is the 18/600 Home form; this page's budget tops out at 14px and it has no grouping.
	 * ROW: StatusMark 16 · AppGlyph 20 · title 14/500 (link to the change) · meta (app #ref, person) · [env Chip · region ratio · word · age] · ONE button.
	 * Identical asks (same app, tier, word) are ONE row and a "N more for <app>" fold (no height animation). Under ~560px the row wraps to two lines.
	 * Neutral ink: hue only on the mark and the env chip.
	 */
	import { InboxOutline, ChevronDownOutline } from 'flowbite-svelte-icons';
	import Card from '$lib/components/Card.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import StatusMark from '$lib/components/StatusMark.svelte';
	import AppGlyph from '$lib/components/AppGlyph.svelte';
	import ApproveButton from './ApproveButton.svelte';
	import { envTheme } from './rollout-view';
	import { approvalTarget, truthAttrs, rollbackOwnedReason, type HomeState } from './data';
	import type { AttentionItem } from './changes-page';
	import { groupAsks, attentionRollupWords, regionRatio, checkName } from './changes-attention';

	let { items, state: hs }: { items: AttentionItem[]; state: HomeState } = $props();
	const groups = $derived(groupAsks(items));
	let opened = $state<Record<string, boolean>>({});
	/* r2 D-9: Approve is the page's ONE .btn-primary (32px): the first approval ask; every other action is secondary */
	const lead = $derived(items.find((a) => a.model.state !== 'failed')?.key ?? null);

	const tagLabel = (a: AttentionItem) => (!a.model.place ? a.model.tier : /^\d+ regions?$/.test(a.model.place) ? a.model.place.replace(/ (regions?)$/, ` ${a.model.tier} $1`) : `${a.model.tier}-${a.model.place}`);
</script>

{#snippet row(a: AttentionItem, nested: boolean)}
	{@const r = a.p.ride.row}
	{@const failed = a.model.state === 'failed'}
	{@const ratio = regionRatio(a)}
	{@const check = checkName(a)}
	{@const owned = a.rollbackHref ? rollbackOwnedReason(a.rollbackHref) : null}
	<div class="contents" data-truth-kind="attention" data-truth-app={a.id.name} data-truth-href={a.href} data-truth-group={failed ? 'failed' : 'approval'} {...r ? truthAttrs(r) : {}}>
		<div class="ca-row tap-zone" class:nested data-ask={a.key} data-state={a.model.state}>
			<span class="ca-mark"><StatusMark state={failed ? 'failed' : 'approval'} recovered={failed && a.model.recovered} tone={failed ? undefined : 'held'} /></span>
			<span class="ca-glyph"><AppGlyph name={a.id.name} size={20} /></span>
			<span class="ca-main">
				<a href={a.href} class="ca-title tap-link t-ui text-fg">{a.model.title || a.id.name}</a>
				<span class="ca-meta t-meta text-fg-subtle"><span class="text-fg-muted">{a.id.name}</span> <span class="t-code-sm">{a.id.ref}</span>{#if a.id.person}{' · '}{a.id.person}{/if}</span>
			</span>
			<span class="ca-right">
				<span class="ca-state">
					{#if a.model.tier}<Chip role="env" theme={envTheme(a.model.tier)} label={tagLabel(a)} />{/if}
					{#if ratio}<span class="t-ui-sm text-fg-subtle" data-ratio>{ratio}</span>{/if}
					<span class="t-ui-sm {failed && a.model.recovered ? 'text-fg-muted' : 'text-fg'}" data-word>{a.model.word}</span>
					{#if check}<span class="t-meta text-fg-muted" data-check>{check}</span>{/if}
					{#if a.model.forAge}<span class="t-meta tabular-nums text-fg-subtle">{a.model.forAge}</span>{/if}
				</span>
				{#if !failed}
					<ApproveButton target={r ? approvalTarget(r, hs) : null} fallbackHref={a.openHref} class={a.key === lead ? 'btn btn-primary btn-sm ca-btn' : 'btn btn-secondary btn-xs ca-btn'} />
				{:else if a.model.recovered && a.retryHref}
					<!-- a recovered failure (every check OK again) leads with Retry, as AttentionCard's retryLead did -->
					<a href={a.retryHref} class="btn btn-secondary btn-xs ca-btn relative z-[1]" data-action="retry">Retry</a>
				{:else if a.rollbackHref && owned}
					<button type="button" disabled title={owned} class="btn btn-secondary btn-xs ca-btn relative z-[1]" data-action="rollback">Roll back</button>
				{:else if a.rollbackHref}
					<a href={a.rollbackHref} class="btn btn-secondary btn-xs ca-btn relative z-[1]" data-action="rollback">Roll back</a>
				{:else}
					<a href={a.openHref} class="btn btn-secondary btn-xs ca-btn relative z-[1]" data-action="open">Open</a>
				{/if}
			</span>
		</div>
	</div>
{/snippet}

<section id="attention" data-section="attention">
	<Card icon={InboxOutline} title="Attention" padded={false}>
		{#snippet rollup()}<span class="t-card-rollup tabular-nums text-fg-subtle">{attentionRollupWords(items)}</span>{/snippet}
		<ul class="ca-list">
			{#each groups as g (g.key)}
				<li class="ca-item" data-ask-group={g.key}>
					{@render row(g.head, false)}
					{#if g.more.length}
						<button type="button" class="ca-more t-ui-sm tap-link" data-more aria-expanded={!!opened[g.key]} aria-controls="ask-{g.key}" onclick={() => (opened[g.key] = !opened[g.key])}>
							{opened[g.key] ? 'Show less' : `${g.more.length} more for ${g.head.id.name}`}<ChevronDownOutline class="ca-chev h-3.5 w-3.5" aria-hidden="true" />
						</button>
						{#if opened[g.key]}
							<div id="ask-{g.key}" class="ca-folded">
								{#each g.more as a (a.key)}{@render row(a, true)}{/each}
							</div>
						{/if}
					{/if}
				</li>
			{/each}
		</ul>
	</Card>
</section>

<style>
	section { scroll-margin-top: 16px; }
	.ca-list { list-style: none; margin: 0; padding: 0; container: ca / inline-size; }
	.ca-item + .ca-item { border-top: 1px solid var(--k-line); }
	/* r2 D-2: title track capped at 28rem, the state facts follow it on a fixed track (not the far card edge), the button keeps the edge (.ca-right is `contents`) */
	/* r2b: ONE two-line anatomy at every row: title 14/500 on line 1, app · #ref · person on line 2 (col 3); the state facts (tag, place, word, age) on the
	   fixed track after the title (col 4, centred across both lines), the action on the card edge. 56px, the same as an In flight row. */
	.ca-row { position: relative; display: grid; grid-template-columns: 16px 20px minmax(0, 28rem) auto minmax(0, 1fr) auto; column-gap: 12px; row-gap: 2px; align-items: center; min-height: 56px; padding: 8px 16px; }
	@media (hover: hover) { .ca-row:hover { background: var(--k-hover); } }
	/* r2 D-7: an opened fold keeps the row's left edge (the folded rows are rows, not an indent) */
	.ca-row.nested { background: transparent; }
	.ca-mark, .ca-glyph { display: inline-flex; }
	.ca-main { grid-column: 3; display: flex; flex-direction: column; gap: 2px; min-width: 0; }
	.ca-title { min-width: 0; overflow-wrap: anywhere; font-weight: 500; }
	.ca-meta { min-width: 0; overflow-wrap: anywhere; line-height: 16px; }
	.ca-right { display: contents; }
	.ca-state { grid-column: 4; display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-start; gap: 4px 10px; min-width: 0; }
	.ca-state > :global(*) { white-space: nowrap; }
	.ca-right :global(.ca-btn) { grid-column: 6; }
	.ca-more { display: inline-flex; align-items: center; gap: 4px; margin: -4px 0 8px 76px; min-height: 28px; color: var(--k-fg-muted); position: relative; z-index: 2; }
	.ca-more:hover { color: var(--k-fg); }
	.ca-more:focus-visible { outline: 2px solid var(--focus-ring-color); outline-offset: 2px; border-radius: 4px; }
	.ca-more :global(.ca-chev) { transition: transform 120ms ease; }
	.ca-more[aria-expanded='true'] :global(.ca-chev) { transform: rotate(180deg); }
	/* under ~560px of card (r2b): line 1 title, line 2 app · ref · person, line 3 the state facts (wrap only between whole items) with the action right-aligned
	   on its own row (44px tap target) */
	@container ca (max-width: 560px) {
		.ca-row { grid-template-columns: 16px 20px minmax(0, 1fr) auto; row-gap: 6px; align-items: start; padding: 10px 12px; }
		.ca-mark, .ca-glyph { grid-row: 1; padding-top: 1px; }
		.ca-main { grid-column: 3 / -1; }
		.ca-state { grid-column: 3 / -1; grid-row: 2; align-self: center; }
		.ca-right :global(.ca-btn) { grid-column: 3 / -1; grid-row: 3; justify-self: end; min-height: 44px; padding: 0 16px; }
		.ca-more { margin-left: 72px; min-height: 44px; }
	}
</style>
