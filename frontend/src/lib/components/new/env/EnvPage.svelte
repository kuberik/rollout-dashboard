<svelte:options runes={true} />

<script lang="ts">
	/**
	 * THE ENVIRONMENT PAGE (ship-envs-v2, 2026-11-30): one column of the Environments pipeline, opened up. Route `/envs/<name>`, a tier or one
	 * production region (`prod-<region>`). The operator's question: "what in this environment needs a look, and why?".
	 *   header     the tier chip + the environment's name (24), its counts on the title's baseline, the adverse part in its ink
	 *   banner     the lead failure here, the shipping #217 Banner (FailureBanner → StatementBanner → Banner), only when one fails
	 *   Failing    the failing apps
	 *   Held       grouped by cause ("Held by Business Hours Only · 3 apps"), the cause in the product's words, never truncated
	 *   Deploying  deploying, checking and paused
	 *   N healthy  folded; it opens in place, and arrives open from the pipeline's "N healthy ›" (#healthy)
	 * Every row is EnvAppRow (mark, name, one state word from app-state-word.ts, build, prod's regions as small marks). No rail, no activity
	 * feed (Activity owns it), no avatars, no filler for an empty section: silence means nothing there. Composition is pipeline.ts `envView`.
	 */
	import { onMount } from 'svelte';
	import { ChevronRightOutline } from 'flowbite-svelte-icons';
	import PageHeader from '$lib/components/PageHeader.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import StatusMark from '$lib/components/StatusMark.svelte';
	import FailureBanner from '../FailureBanner.svelte';
	import { envTheme } from '../rollout-view';
	import EnvAppRow from './EnvAppRow.svelte';
	import { appsCount, type EnvView } from './pipeline';

	let { V }: { V: EnvView } = $props();
	const S = $derived(V.s);
	const INK = { danger: 'text-danger', held: 'text-held' } as const;
	let open = $state(false);
	onMount(() => { if (location.hash === '#healthy') open = true; });
	const sections = $derived([
		{ key: 'moving', title: 'Deploying', lines: S.moving }
	]);
</script>

<div class="w-full px-4 py-6 sm:px-6" data-page="env" data-truth-page="env" data-truth-env={V.name}>
	<div class="flex min-w-0 flex-col gap-6" data-env-page>
		<PageHeader title={V.title} class="-mb-1">
			{#snippet leading()}<Chip role="env" theme={envTheme(V.tier)} label={V.tier} wide />{/snippet}
			{#snippet actions()}
				<span class="t-meta tabular-nums" data-env-counts>
					{#each S.counts as part, j (part.text)}{#if j}<span class="text-fg-subtle">{' · '}</span>{/if}<span class={part.ink ? INK[part.ink] : 'text-fg-muted'}>{part.text}</span>{/each}
				</span>
			{/snippet}
		</PageHeader>

		{#if V.banner}
			<div class="contents" data-truth-kind="banner" data-truth-app={V.banner.row.app}><FailureBanner b={V.banner} /></div>
		{/if}

		{#if S.failing.length}
			<section class="sec" id="failing" data-section="failing">
				<h2 class="sec-h t-card-title">Failing <span class="t-meta text-fg-subtle tabular-nums">{S.failing.length}</span></h2>
				<ul class="box">{#each S.failing as l (l.app)}<EnvAppRow line={l} wide quiet={!l.recovered} />{/each}</ul>
			</section>
		{/if}

		{#if S.held.length}
			<section class="sec" id="held" data-section="held">
				<h2 class="sec-h t-card-title">Held <span class="t-meta text-fg-subtle tabular-nums">{S.held.reduce((n, g) => n + g.lines.length, 0)}</span></h2>
				<div class="box">
					{#each S.held as g (g.cause)}
						<div class="grp" data-held-cause={g.cause}>
							<p class="grp-h t-ui-sm"><span class="text-held">{g.cause}</span><span class="text-fg-subtle">{` · ${appsCount(g.lines.length)}`}</span></p>
							<ul class="grp-rows">{#each g.lines as l (l.app)}<EnvAppRow line={l} wide quiet />{/each}</ul>
						</div>
					{/each}
				</div>
			</section>
		{/if}

		{#each sections as sec (sec.key)}
			{#if sec.lines.length}
				<section class="sec" id={sec.key} data-section={sec.key}>
					<h2 class="sec-h t-card-title">{sec.title} <span class="t-meta text-fg-subtle tabular-nums">{sec.lines.length}</span></h2>
					<ul class="box">{#each sec.lines as l (l.app)}<EnvAppRow line={l} wide />{/each}</ul>
				</section>
			{/if}
		{/each}

		{#if S.healthy.length}
			<section class="sec" id="healthy" data-section="healthy">
				<div class="box">
					<button type="button" class="fold t-ui-sm" aria-expanded={open} onclick={() => (open = !open)} data-healthy-fold={S.healthy.length}>
						<StatusMark state="newest" />
						<span class="tabular-nums">{S.healthy.length} healthy</span>
						<ChevronRightOutline class="fold-chev h-3 w-3" aria-hidden="true" />
					</button>
					{#if open}<ul class="fold-rows">{#each S.healthy as l (l.app)}<EnvAppRow line={l} wide />{/each}</ul>{/if}
				</div>
			</section>
		{/if}

		{#if !S.total}
			<p class="t-meta text-fg-subtle" data-list-empty>Nothing runs here yet.</p>
		{/if}
	</div>
</div>

<style>
	.sec { display: flex; flex-direction: column; gap: 8px; scroll-margin-top: 16px; min-width: 0; }
	.sec-h { margin: 0; display: flex; align-items: baseline; gap: 8px; }
	.box { margin: 0; padding: 0; border: 1px solid var(--k-line); border-radius: 8px; background: var(--k-surface); overflow: hidden; min-width: 0; }
	.grp + .grp { border-top: 1px solid var(--k-line); }
	.grp-h { margin: 0; padding: 10px 16px; border-bottom: 1px solid var(--k-line-subtle); overflow-wrap: anywhere; }
	.grp-rows, .fold-rows { margin: 0; padding: 0; }
	.fold-rows { border-top: 1px solid var(--k-line); }
	.fold { display: flex; align-items: center; gap: 8px; width: 100%; min-height: 44px; padding: 0 16px; color: var(--k-fg-muted); text-align: left; }
	.fold:hover { background: var(--k-hover); color: var(--k-fg); }
	.fold:focus-visible { outline: 2px solid var(--focus-ring-color); outline-offset: -2px; }
	.fold :global(.fold-chev) { transition: transform var(--k-dur-fast, 120ms); }
	.fold[aria-expanded='true'] :global(.fold-chev) { transform: rotate(90deg); }
	@media (max-width: 639.98px) { .grp-h { padding: 10px 12px; } .fold { padding: 0 12px; } }
</style>
