<svelte:options runes={true} />

<script lang="ts">
	/**
	 * R5 ENV CARD (rollouts r5 "Views", Environments view). Role: ONE environment and every filtered rollout in it, as one Card.
	 * Why not R2's stage card: R2 lists changes at a stage; this lists ROLLOUTS (app x place) and is one of three views of the same filtered set.
	 * Reference: Card (47 header, icon, rollup) with the film env tag (Chip role="env") in the title slot, rows like the film's build row
	 * (16 mark slot, 14/500 name, 13 muted region, 12/500 neutral state word, tabular age). No glyph (the film has one blue; AppGlyph is multi-hue),
	 * no version or spark (the Cards view carries those). Rollup "12 rollouts · 1 failing" is the rows listed. Env is the card, so no tag per row.
	 *   mark . name  region ........ state word + detail . age         one line >= 560 (card), name wraps, never truncates
	 *   phone:        mark . name ........ age   /   region . state
	 */
	import { GridOutline } from 'flowbite-svelte-icons';
	import Card from '$lib/components/Card.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import StatusMark from '$lib/components/StatusMark.svelte';
	import FilmMark from '$lib/components/home/film/FilmMark.svelte';
	import { envTheme } from '../rollout-view';
	import { truthAttrs } from '../data';
	import { wordText } from './dir-model';
	import { ENV_CAP, cap, rollup as rollupText, type EnvGroup } from './r5-model';

	let { group }: { group: EnvGroup } = $props();
	let all = $state(false);
	const C = $derived(cap(group.items, ENV_CAP, all));
	const attrs = (i: EnvGroup['items'][number]) => (i.src.kind === 'active' ? truthAttrs(i.src.row.row) : { 'data-truth-state': 'healthy', 'data-truth-group': 'rest' });
</script>

<section class="min-w-0" id="env-{group.tier}" data-section="env" data-env={group.tier}>
	<Card icon={GridOutline} title={group.tier} padded={false}>
		{#snippet titleSlot()}<Chip role="env" theme={envTheme(group.tier)} label={group.tier} wide />{/snippet}
		{#snippet rollup()}<span class="t-card-rollup tabular-nums text-fg-subtle" data-env-rollup>{rollupText(group.items.length, group.failing)}</span>{/snippet}
		<ul class="rows" data-rollout-list>
			{#each C.shown as i (i.key)}
				<li class="r" data-r5-row data-key={i.key} data-state={i.state} data-truth-kind="rollout" data-truth-app={i.name} data-truth-href={i.href} {...attrs(i)}>
					<span class="mk">{#if i.mark === 'done'}<FilmMark mark="done" />{:else if i.mark === 'rolledback'}<FilmMark mark="back" />{:else}<StatusMark state={i.mark} recovered={i.recovered} />{/if}</span>
					<a href={i.href} class="tap-link nm" aria-label="{i.name}, {group.tier}{i.place ? ` ${i.place}` : ''}, {wordText(i.word)}">{i.name}</a>
					<span class="pl">{i.place}</span>
					<span class="sn"><span class="wd" data-state-word>{wordText(i.word)}</span>{#if i.detail}<span class="dt">{i.detail}</span>{/if}</span>
					<span class="ag">{i.age}</span>
				</li>
			{/each}
		</ul>
		{#if C.more || all}{#if group.items.length > ENV_CAP}<div class="more"><button type="button" class="nav-link t-meta" aria-expanded={all} onclick={() => (all = !all)}>{all ? 'Show fewer' : `Show ${C.more} more`}</button></div>{/if}{/if}
	</Card>
</section>

<style>
	.rows { list-style: none; margin: 0; padding: 0; container-type: inline-size; }
	.r { display: grid; grid-template-columns: 16px minmax(0, 1fr) auto auto auto; align-items: center; column-gap: 16px; min-height: 48px; box-sizing: border-box; padding: 4px 16px; border-top: 1px solid var(--k-line-subtle); min-width: 0; }
	.r:first-child { border-top: 0; }
	.r:hover { background: var(--k-hover); }
	.mk { display: grid; place-items: center; }
	.nm { font-size: 14px; line-height: 20px; font-weight: 500; letter-spacing: -0.004em; color: var(--k-fg); min-width: 0; overflow-wrap: anywhere; border-radius: 4px; justify-self: start; }
	.nm:hover { text-decoration: underline; text-underline-offset: 2px; }
	.nm:focus-visible { outline: 2px solid var(--k-focus); outline-offset: 2px; }
	.pl { font-size: 13px; line-height: 20px; color: var(--k-fg-muted); white-space: nowrap; min-width: 0; }
	.sn { display: flex; align-items: baseline; gap: 8px; font-size: 12px; line-height: 16px; font-weight: 500; color: var(--k-fg); min-width: 0; }
	.wd { white-space: nowrap; }
	.dt { font-weight: 400; color: var(--k-fg-subtle); white-space: nowrap; }
	.ag { font-size: 12px; line-height: 16px; color: var(--k-fg-subtle); text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; min-width: 3ch; }
	.more { padding: 4px 16px 8px; border-top: 1px solid var(--k-line-subtle); }
	.more .nav-link { min-height: 44px; display: inline-flex; align-items: center; }
	@container (max-width: 719px) { .dt { display: none; } }
	@container (max-width: 559px) {
		.r { grid-template-columns: 16px minmax(0, 1fr) auto; column-gap: 12px; row-gap: 4px; padding: 12px; align-items: start; }
		.mk { padding-top: 2px; }
		.nm { grid-column: 2; grid-row: 1; }
		.ag { grid-column: 3; grid-row: 1; line-height: 20px; }
		.pl { grid-column: 2; grid-row: 2; align-self: center; }
		.sn { grid-column: 3; grid-row: 2; justify-self: end; }
	}
</style>
