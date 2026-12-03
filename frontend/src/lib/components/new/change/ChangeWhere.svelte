<script lang="ts">
	/**
	 * change-page-why (`?opt=why`, 2026-12-03) — "WHERE IT RUNS", the change page's focal card.
	 * ROLE: the answer to "where is my change now, and what holds it?" and, for the engineer on call, "where else does it run?": every place the
	 * change touches, across every app it ships as, in one drawing (CHANGE-PAGE-WHY.md).
	 * WHY NOT AppBuilds: that ledger is keyed by BUILD for one app (an app's builds and where each runs); a change is keyed by APP (the build that
	 * carries it in each app), and the other builds of those apps are not this page's subject. The ROWS are AppBuilds' / PlaceRow's own: the film's
	 * Builds card (build row 44 + place rows 32: 5px rest dot or the state mark, the env tag, one neutral state word, age at the right). Nothing new
	 * is drawn: app glyph, t-code build, the env Chip, StatusMark / HeldGlyph / the rest dot, the hollow ring of a step not reached (PipeMark's).
	 * Colour lives only on the marks, the env tags and the app glyph (FILM-BAR §5a): every word here is neutral ink.
	 * VOLUME (§5c): where-model.ts folds a resting tier past 3 places, resting apps past 3 apps, and apps past 8 into one row.
	 */
	import Card from '$lib/components/Card.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import StatusMark from '$lib/components/StatusMark.svelte';
	import HeldGlyph from '$lib/components/HeldGlyph.svelte';
	import AppGlyph from '$lib/components/AppGlyph.svelte';
	import { ServerOutline, UndoOutline } from 'flowbite-svelte-icons';
	import { envTheme } from '../rollout-view';
	import type { Where, WhereRow } from './where-model';

	let { where, class: className = '' }: { where: Where; class?: string } = $props();
	let showAll = $state(false);
	const multi = $derived(where.apps.length > 1);
</script>

{#snippet mark(r: WhereRow)}
	<span class="wr-mark flex h-5 w-4 items-center justify-center" data-where-mark={r.mark}>
		{#if r.mark === 'rest'}<span class="wr-ok rounded-full"></span>
		{:else if r.mark === 'none'}<span class="wr-todo rounded-full"></span>
		{:else if r.mark === 'back'}<UndoOutline class="h-4 w-4 text-fg-muted" aria-hidden="true" />
		{:else if r.mark === 'held'}<HeldGlyph size={16} class="text-fg-muted" title={r.word} />
		{:else}<StatusMark state={r.mark as never} recovered={r.recovered} yours={r.yours} tone={r.mark === 'approval' && !r.yours ? 'neutral' : undefined} />{/if}
	</span>
{/snippet}

<Card icon={ServerOutline} title="Where it runs" verdict={where.rollup} padded={false} class="min-w-0 {className}">
	<ul class="wh" data-where>
		{#each where.apps as a, ai (a.app)}
			<li class="min-w-0 {ai > 0 ? 'border-t border-line-subtle' : ''}" data-where-app={a.app} data-where-state={a.state}>
				<div class="wa">
					<AppGlyph name={a.app} size={20} />
					<a href="/apps/{a.app}" class="t-ui min-w-0 truncate text-fg hover:underline" data-where-name>{a.app}</a>
					{#if a.build}<span class="t-code-sm whitespace-nowrap text-fg-muted" data-where-build>{a.build}</span>{/if}
					<!-- a one-app change: the card's rollup already is this app's count (one fact, once) -->
					{#if multi}<span class="t-meta ml-auto whitespace-nowrap tabular-nums text-fg-subtle" data-where-rollup>{a.rollup}</span>{/if}
				</div>
				{#if !a.folded || showAll}
					<ul class="pb-2">
						{#each a.rows as r (r.key)}
							<li class="wp {r.href ? 'tap-zone hover:bg-hover' : ''}" data-where-row={r.chip} data-where-word={r.word}>
								{@render mark(r)}
								<span class="wp-mid">
									{#if r.href}<a href={r.href} class="tap-link flex min-w-0 items-center" aria-label="{a.app} in {r.chip}"><Chip role="env" theme={envTheme(r.tier)} label={r.chip} wide /></a>
									{:else}<span class="flex min-w-0 items-center gap-2"><Chip role="env" theme={envTheme(r.tier)} label={r.chip} /><span class="t-meta text-fg-subtle">{r.count}</span></span>{/if}
									<span class="wp-word t-ui-sm min-w-0 text-fg"><span class={r.state === 'rest' || r.state === 'none' ? 'font-normal' : ''}>{r.word}</span>{#if r.note}<span class="t-meta text-fg-subtle" data-where-note>{' '}{r.note}</span>{/if}</span>
								</span>
								<span class="wp-age t-meta tabular-nums text-fg-subtle">{r.age}</span>
							</li>
						{/each}
					</ul>
				{/if}
			</li>
		{/each}
		{#if where.more > 0 || (multi && where.apps.some((a) => a.folded))}
			<li class="border-t border-line-subtle">
				<button type="button" class="wa-more t-meta w-full text-left text-fg-muted hover:bg-hover" onclick={() => (showAll = !showAll)} aria-expanded={showAll} data-where-more>
					{#if showAll}Show fewer{:else if where.more > 0}{where.more} more app{where.more === 1 ? '' : 's'}{:else}Show every place{/if}
				</button>
			</li>
		{/if}
	</ul>
</Card>

<style>
	.wh { container-type: inline-size; }
	/* the app row: the film's build row (44) one step up to 48, glyph at the card's 16px inset */
	.wa { display: flex; align-items: center; gap: 10px; min-height: 48px; padding: 0 16px; min-width: 0; }
	.wa-more { display: flex; align-items: center; min-height: 44px; padding: 0 16px 0 46px; }
	/* the place row: PlaceRow's grammar. Phone: mark | chip + word (right) | age; >= 560: the film's 32px rows, word on its own track */
	.wp { position: relative; display: grid; grid-template-columns: 16px minmax(0, 1fr) auto; column-gap: 8px; align-items: center; min-height: 44px; padding: 2px 16px 2px 32px; }
	.wp-mid { display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: center; column-gap: 12px; min-width: 0; }
	.wp-word { text-align: right; white-space: normal; }
	.wp-age { min-width: 0; text-align: right; white-space: nowrap; }
	.wp-age:empty { display: none; }
	.wr-ok { width: 5px; height: 5px; background: var(--k-success-solid); }
	.wr-todo { width: 8px; height: 8px; box-shadow: inset 0 0 0 1.5px var(--k-fg-subtle); }
	@container (min-width: 560px) {
		.wp { min-height: 32px; padding-left: 46px; grid-template-columns: 16px minmax(0, 1fr) 56px; }
		.wp-mid { grid-template-columns: max(220px, calc(50cqw - 80px)) minmax(0, 1fr); }
		.wp-word { text-align: left; }
		.wp-age:empty { display: block; }
	}
</style>
