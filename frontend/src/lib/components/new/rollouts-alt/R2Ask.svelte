<svelte:options runes={true} />

<script lang="ts">
	/**
	 * R2 ASK ROW (rollouts r2). Role: one thing that needs a person, in the "Needs a person" card. Borrowed from Home's h2b QueueRow
	 * (exp/home-h2): mark . glyph . app . ENV chip . the fact (the short reason, or the change an approval waits on) . bare age. Only the lead acts:
	 * the failing lead carries the page's one primary Roll back (the shared failure-action wording and href), every other row opens its rollout.
	 * Why not QueueRow itself: it lives on the exp/home-h2 branch and reads home-film's NeedRow; this row reads the /rollouts StrandRow facts.
	 */
	import StatusMark from '$lib/components/StatusMark.svelte';
	import AppGlyph from '$lib/components/AppGlyph.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import { UndoOutline, PlaySolid } from 'flowbite-svelte-icons';
	import { envTheme } from '../rollout-view';
	import type { R2Ask } from './r2-model';
	let { ask, lead = false }: { ask: R2Ask; lead?: boolean } = $props();
	const Icon = $derived(ask.act?.key === 'retry' ? PlaySolid : UndoOutline);
</script>

<li class="qa tap-zone" class:qa-lead={lead} data-r2-ask data-ask-kind={ask.mark} data-truth-app={ask.app}>
	<span class="qa-mk"><StatusMark state={ask.mark} recovered={ask.recovered} yours={ask.mark === 'approval' ? true : undefined} /></span>
	<AppGlyph name={ask.app} size={20} />
	<a href={ask.href} class="tap-link qa-app" title={ask.word}>{ask.app}</a>
	<span class="qa-env"><Chip role="env" theme={envTheme(ask.tier)} label={ask.place && !/^\d+ regions?$/.test(ask.place) ? `${ask.tier}-${ask.place}` : ask.tier} wide /></span>
	<span class="qa-fact">{ask.fact}</span>
	<span class="qa-age tabular-nums">{ask.age}</span>
	{#if lead && ask.act}
		<span class="qa-act" data-row-act={ask.act.key}>
			{#if ask.act.href}<a class="btn btn-primary btn-sm" href={ask.act.href} aria-label="{ask.act.label} {ask.app}"><Icon class="h-4 w-4" aria-hidden="true" />{ask.act.label}</a>
			{:else}<button type="button" class="btn btn-primary btn-sm" disabled title={ask.act.title} aria-label="{ask.act.label} {ask.app}"><Icon class="h-4 w-4" aria-hidden="true" />{ask.act.label}</button>{/if}
		</span>
	{/if}
</li>

<style>
	.qa { position: relative; display: grid; grid-template-columns: 16px 20px auto auto minmax(0, 1fr) auto auto; align-items: center; column-gap: 8px; min-height: 48px; padding: 6px 16px; border-top: 1px solid var(--k-line-subtle); }
	.qa:first-child { border-top: 0; }
	.qa:hover { background: var(--k-hover); }
	.qa-mk { display: grid; place-items: center; width: 16px; }
	.qa-app { font-size: 14px; font-weight: 500; color: var(--k-fg); white-space: nowrap; }
	.qa-env { display: inline-flex; }
	.qa-fact { min-width: 0; padding-left: 4px; font-size: 13px; color: var(--k-fg-muted); overflow-wrap: anywhere; }
	.qa-age { font-size: 12px; color: var(--k-fg-subtle); white-space: nowrap; text-align: right; }
	.qa-act { display: flex; margin-left: 4px; position: relative; z-index: 1; }
	.qa-act .btn { gap: 8px; }
	.qa-lead { min-height: 56px; background: var(--k-subtle); }
	.qa-lead:hover { background: var(--k-subtle); }
	@media (max-width: 639.98px) {
		.qa { grid-template-columns: 16px 20px minmax(0, 1fr) auto auto; row-gap: 4px; padding: 10px 12px; }
		.qa-app, .qa-env, .qa-age { grid-row: 1; }
		.qa-app { grid-column: 3; }
		.qa-env { grid-column: 4; }
		.qa-age { grid-column: 5; }
		.qa-fact { grid-column: 3 / 6; grid-row: 2; padding-left: 0; }
		.qa-act { grid-column: 1 / -1; grid-row: 3; margin: 4px 0 0; }
		.qa-act .btn { width: 100%; min-height: 44px; justify-content: center; }
	}
</style>
