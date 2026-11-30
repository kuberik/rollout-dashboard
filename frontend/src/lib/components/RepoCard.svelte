<svelte:options runes={true} />

<script lang="ts">
	/**
	 * THE REPO CARD (r39; kit parts/repocard.js `repoCard` / `repoList`): "a repo's changes on its environment row". Plays the
	 * role RepoLedgerCard / YourChangesCard rows played (those stay until a page moves). Anatomy: identity row (monogram 20 ·
	 * name 15/600 · rollup right, adverse in ink) over a FULL-WIDTH environment row — a neutral filled cell per tier (and a
	 * leading "merged" cell), the repo's changes as beads inside the cell they reached — and "N landed" at the row's end.
	 *
	 *   shell="card"  one bordered card per repo, for an EVEN grid (Changes: Your changes / Team)
	 *   shell="item"  a list item for `RepoList` (Home's ONE list card: the env row sits in the full main width, never wraps at 1440)
	 *
	 * Why not PromotionLane: its nodes are rollouts of one app; a repo's cells hold CHANGES (beads) and exist without a rollout.
	 * It borrows the lane's cell geometry (28px, 6px radius, --k-subtle fill, no border) and ChangeDot's bead. The model is
	 * view-models/repo-card.ts (unit-tested); nothing is decided here.
	 */
	import { hueInk } from '$lib/view-models/state-tone';
	import AppGlyph from '$lib/components/AppGlyph.svelte';
	import RepoCells from '$lib/components/RepoCells.svelte';
	import type { RepoCardModel } from '$lib/view-models/repo-card';

	/** `detail` (r5-home options): the repo's newest change in flight, a third column of a wide item row (a row narrower than 52rem leaves it out) */
	let { model, href, shell = 'card', team = false, detail = null, class: className = '' }: { model: RepoCardModel; href: string; shell?: 'card' | 'item'; team?: boolean; detail?: { ref: string; title: string; age: string } | null; class?: string } = $props();
	/** a repo that deploys several apps says which, once, quietly under the title: "deploys a, b +2" (two names, the full list in the title attribute); single-app repos print nothing */
	const deploys = $derived((model.apps?.length ?? 0) > 1 && shell === 'card' ? { text: `deploys ${model.apps!.slice(0, 2).join(', ')}${model.apps!.length > 2 ? ` +${model.apps!.length - 2}` : ''}`, full: model.apps!.join(', ') } : null);
</script>

{#if shell === 'item'}
	<!-- ship-home 2026-11-30: one ROW of Home's "Your changes" Card (the film's list row). r5-home (2026-11-30, Luka's 2400px screenshot: the
	     rollup sat a screen-width from its strip): the rollup is the identity's second line, under the name, so the answer reads with the name it
	     belongs to at every width; the strip follows on the same row (on a fixed name track, so every strip starts at one x), or below it when the
	     row is narrower than 36rem (a phone, a grid cell) -->
	<li class="rc rc-item relative min-w-0 hover:bg-hover {className}" data-repo={model.repo}>
		<a {href} class="absolute inset-0 z-0" aria-label={model.repo}></a>
		<div class="rc-in px-4 py-3 max-sm:px-3">
			<div class="rc-id pointer-events-none relative z-[1] flex min-w-0 items-start gap-2">
				<AppGlyph name={model.repo} size={20} class="mt-px shrink-0" />
				<div class="min-w-0">
					<h3 class="t-body min-w-0 font-medium text-fg [overflow-wrap:anywhere]">{model.repo}</h3>
					{#if model.landed || model.rollup.length}<p class="rc-end t-meta m-0 flex flex-wrap items-center gap-x-1.5 tabular-nums" data-repo-rollup>
						{#each model.rollup as p, i (p.text)}{#if i}<span class="text-fg-disabled" aria-hidden="true">·</span>{/if}<span class={p.ink ? hueInk(p.ink) : 'text-fg-subtle'}>{p.text}</span>{/each}
						{#if model.landed}{#if model.rollup.length}<span class="text-fg-disabled" aria-hidden="true">·</span>{/if}<span class="pointer-events-auto text-fg-subtle" title={model.landedTitle}><b class="font-medium text-fg-muted">{model.landed}</b> landed</span>{/if}
					</p>{/if}
				</div>
			</div>
			<div class="rc-cells pointer-events-none relative z-[1] min-w-0"><RepoCells cells={model.cells} /></div>
			{#if detail}<p class="rc-detail t-meta pointer-events-none relative z-[1] m-0 min-w-0 text-fg-subtle [overflow-wrap:anywhere]" data-repo-latest><span class="mr-1 font-mono text-fg-muted">{detail.ref}</span>{detail.title}{#if detail.age}<span class="px-1 text-fg-disabled" aria-hidden="true">·</span><span class="whitespace-nowrap tabular-nums">{detail.age} ago</span>{/if}</p>{/if}
		</div>
	</li>
{:else}
<article class="rc relative flex min-w-0 flex-col gap-2.5 rounded-md border border-line bg-surface p-4 {className}" data-repo={model.repo}>
	<a {href} class="absolute inset-0 z-0 rounded-md" aria-label={model.repo}></a>
	<header class="pointer-events-none relative z-[1] flex min-w-0 items-center gap-2">
		{#if !team}<AppGlyph name={model.repo} size={20} class="shrink-0" />{/if}
		<h3 class="min-w-0 truncate {team ? 't-ui font-medium' : 't-card-title'} text-fg">{model.repo}</h3>
		<span class="t-meta ml-auto flex shrink-0 items-center gap-1.5 tabular-nums">
			{#each model.rollup as p, i (p.text)}{#if i}<span class="text-fg-disabled" aria-hidden="true">·</span>{/if}<span class={hueInk(p.ink)}>{p.text}</span>{/each}
		</span>
	</header>
	{#if deploys}<p class="t-meta pointer-events-none relative z-[1] -mt-1 min-w-0 truncate text-fg-subtle {team ? '' : 'pl-7'}" title="deploys {deploys.full}" data-repo-apps>{deploys.text}</p>{/if}
	<div class="rc-row pointer-events-none relative z-[1] flex min-w-0 gap-1.5 flex-col">
		<RepoCells cells={model.cells} />
		{#if model.landed}<span class="t-meta pointer-events-auto shrink-0 whitespace-nowrap text-fg-subtle self-end" title={model.landedTitle}><b class="font-medium tabular-nums text-fg-muted">{model.landed}</b> landed</span>{/if}
	</div>
</article>
{/if}

<style>
	/* r5-home: the row is a size container, so the SAME row lays out by its own width (a full-width list row, a grid cell, a phone): name + rollup
	   on a fixed track, then the strip; under 36rem the strip goes below the name. The strip's track is definite (EnvRow is a size container). */
	.rc-item { container-type: inline-size; }
	.rc-in { display: grid; grid-template-columns: minmax(0, 1fr); align-items: center; row-gap: 8px; column-gap: 16px; }
	@container (min-width: 36rem) { .rc-in { grid-template-columns: minmax(11rem, 14rem) minmax(0, 1fr); } }
	.rc-detail { display: none; }
	@container (min-width: 52rem) {
		.rc-in:has(.rc-detail) { grid-template-columns: minmax(11rem, 14rem) minmax(0, 24rem) minmax(0, 1fr); }
		.rc-detail { display: block; }
	}
</style>
