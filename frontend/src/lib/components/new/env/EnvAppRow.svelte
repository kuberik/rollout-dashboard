<svelte:options runes={true} />

<script lang="ts">
	/**
	 * ONE APP IN ONE ENVIRONMENT (ship-envs-v2, 2026-11-30). Role: a row of the Environments pipeline's columns and of the environment page's
	 * sections, the same object at every width: the 16px status mark, the app's name, ONE state word from `app-state-word.ts` (a hold says its
	 * cause instead: "Held by payments-svc", never truncated) and the running build; `sites` adds prod's regions as small marks, each named.
	 * The row reads its CONTAINER (`envrows`, set by the box that holds it): under 520px it stacks (name, then word · build); from 520px (r5: was 400, where a cause wrapped in 3 of 4 rows) it is
	 * one line on fixed tracks, so builds share one left edge in every section.
	 * Marks: StatusMark for every state it owns; Paused is a neutral pause (it is not held by anyone) and Rolled back the rollback glyph in the
	 * warning tone (the #217 Banner's rollback ink), so a held count never sits beside a mark of another state.
	 * Why nothing existing fits: AppCard is the /apps tile (env strip, glyph, card chrome); the retired GangwayTile and DayRow drew beads and
	 * history this page no longer shows. Borrows the rollout ledger's row grammar (16px status column at one x, 12px rows, t-ui name) and AppCard's SiteMark.
	 */
	import { PauseOutline, UndoOutline } from 'flowbite-svelte-icons';
	import StatusMark from '$lib/components/StatusMark.svelte';
	import SiteMark from '$lib/components/SiteMark.svelte';
	import { href as hrefOf } from '$lib/paths';
	import { MARK_OF, type AppLine } from './pipeline';
	import HoldKindMark from '../HoldKindMark.svelte';
	import NodeMark from '$lib/components/NodeMark.svelte';
	import { waveOptOf } from '$lib/view-models/wave-mark';
	import { page } from '$app/state';

	let { line, quiet = false, sites = false }: { line: AppLine; /** the section or group header already says the state ("Failing", "Held by Business hours"): the row drops its word, the mark keeps it */ quiet?: boolean; /** draw prod's regions (the environment page) */ sites?: boolean } = $props();
	const INK: Record<AppLine['look'], string> = { failing: 'text-fg', held: 'text-fg', moving: 'text-fg-muted', healthy: 'text-fg-subtle' };
	/** ?opt=wavemark | wavedots | wavebar (Luka 2026-12-04): prod's regions as ONE object. The row's own mark already is the worst place, so
	 *  wavemark adds only the true count ("1 of 3"); wavedots caps the dots at 5 then +N; wavebar draws the one bar. */
	const waveOpt = $derived(waveOptOf(page?.url?.searchParams));
	const WORD_OF: Record<string, string> = { failed: 'Failing', stuck: 'Stuck', approval: 'Waiting', held: 'Held', rolledBack: 'Rolled back', paused: 'Paused', deploying: 'Deploying', checking: 'Checking', rest: 'Deployed' };
	/** topology order (wave, leader, name), the strip's and the picker's own; the default row keeps its order */
	const topo = (xs: AppLine['sites']) => [...xs].sort((a, b) => (a.wave ?? 1) - (b.wave ?? 1) || Number(!!b.leader) - Number(!!a.leader) || a.label.localeCompare(b.label));
	const sitesTitle = $derived(line.sites.length > 1 ? topo(line.sites).map((s) => `${s.label}: ${s.key === 'failed' && s.recovered ? 'Failed' : WORD_OF[s.key] ?? s.key}`).join('\n') : undefined);
	const ink = $derived(line.key === 'rolledBack' ? 'text-fg' : line.look === 'failing' && line.recovered ? 'text-fg-muted' : INK[line.look]);
</script>

<li class="ear" class:ear-q={quiet} data-env-app={line.app} data-look={line.look} data-state-key={line.key}>
	<a class="ear-a" href={hrefOf(line.href)} title={waveOpt ? sitesTitle : undefined}>
		<span class="ear-mark" title={line.word}>
			{#if line.key === 'paused'}<span class="own own-paused" role="img" aria-label={line.word}><PauseOutline class="h-3 w-3" aria-hidden="true" /></span>
			{:else if line.key === 'rolledBack'}<span class="own own-rb" role="img" aria-label={line.word}><UndoOutline class="h-2.5 w-2.5" aria-hidden="true" /></span>
			{:else}<StatusMark state={MARK_OF[line.key]} recovered={line.recovered} label={line.word} />{/if}
		</span>
		<span class="ear-name t-ui">{line.app}</span>
		<span class="ear-word t-ui-sm {ink}" class:ear-blank={quiet} data-word data-hold-kind={!quiet && line.cause && line.causeKind ? line.causeKind : undefined}>{#if !quiet && line.cause && line.causeKind}<HoldKindMark kind={line.causeKind} />{/if}{quiet ? '' : (line.cause ?? line.word)}</span>
		<span class="ear-ver t-code-sm text-fg-subtle" class:ear-blank={!line.version}>{line.version ?? ''}</span>
		{#if sites && line.sites.length}
			{#if waveOpt === 'wavemark' && line.sites.length > 1}
				<!-- ?opt=wavemark (AD r1): the row's own mark already IS the most urgent place, and a bare count beside the version read as "2.4.0 on
				     1 of 6". The row draws no second object; the per-place breakdown is the row's title (hover) and the app's own strip. -->
			{:else if waveOpt && line.sites.length > 1}
				<span class="ear-sites" data-sites data-wave-opt={waveOpt}>
					<NodeMark sites={topo(line.sites).map((s) => ({ key: s.label, name: s.label, state: s.state, recovered: s.recovered, wave: s.wave ?? null }))} opt={waveOpt} label={line.app} />
				</span>
			{:else}
			<span class="ear-sites" data-sites>
				{#each line.sites as s (s.label)}<span class="ear-site" title="{s.label}: {s.key === 'rest' ? 'Deployed' : s.key}" aria-label={s.label}><SiteMark state={s.state} recovered={s.recovered} /></span>{/each}
			</span>
			{/if}
		{/if}
	</a>
</li>

<style>
	.ear { list-style: none; }
	.ear + .ear { border-top: 1px solid var(--k-line-subtle); }
	/* stacked (under 520px of box): name on line one; word · build · sites wrap on line two */
	.ear-a { display: grid; grid-template-columns: 16px auto auto 1fr; grid-template-areas: 'mark name name name' '. word ver sites'; column-gap: 8px; row-gap: 2px; align-items: center; justify-items: start; padding: 12px; min-height: 44px; color: var(--k-fg); }
	.ear-a:hover { background: var(--k-hover); }
	.ear-a:focus-visible { outline: 2px solid var(--focus-ring-color); outline-offset: -2px; }
	.ear-mark { grid-area: mark; display: inline-flex; }
	.ear-name { grid-area: name; min-width: 0; overflow-wrap: anywhere; }
	.ear-word { grid-area: word; overflow-wrap: anywhere; }
	.ear-blank { display: none; }
	/* no word on this row: the build takes the word's slot, so it starts under the name */
	.ear-q .ear-a { grid-template-areas: 'mark name name name' '. ver sites sites'; }
	.ear-ver { grid-area: ver; white-space: nowrap; }
	.ear-sites { grid-area: sites; display: inline-flex; flex-wrap: wrap; gap: 4px; }
	.ear-site { display: inline-flex; }
	/* one line on fixed tracks: mark · name · word · build (· sites), so every build starts at one x */
	@container envrows (min-width: 520px) {
		.ear-a, .ear-q .ear-a { grid-template-columns: 16px minmax(0, 1fr) minmax(0, max-content) 96px; grid-template-areas: 'mark name word ver'; column-gap: 12px; }
		/* AD r5 E5: the cause takes the width it needs (a hold's cause no longer wraps beside a short name), the name the rest; the rows of one
		   list share those tracks (subgrid on the list), so every word starts at one x. The edge tracks carry the row's 12px padding. */
		:global(ul:has(> .ear):not(:has(> :not(.ear)))) { display: grid; grid-template-columns: 28px minmax(0, 1fr) minmax(0, max-content) 108px; column-gap: 12px; }
		:global(ul:has(> .ear):not(:has(> :not(.ear)))) > .ear { grid-column: 1 / -1; display: grid; grid-template-columns: subgrid; }
		:global(ul:has(> .ear):not(:has(> :not(.ear)))) > .ear > .ear-a { grid-column: 1 / -1; grid-template-columns: subgrid; }
		.ear-blank { display: block; }
		.ear-sites { grid-column: 2 / -1; grid-row: 2; }
	}
	@container envrows (min-width: 760px) {
		.ear-a, .ear-q .ear-a { grid-template-columns: 16px 224px 256px 96px minmax(0, 1fr); grid-template-areas: 'mark name word ver sites'; padding: 12px 16px; }
		/* fixed tracks from 760px: the list stops being a grid (each row's own tracks already line up) */
		:global(ul:has(> .ear):not(:has(> :not(.ear)))) { display: block; }
		:global(ul:has(> .ear):not(:has(> :not(.ear)))) > .ear > .ear-a { grid-template-columns: 16px 224px 256px 96px minmax(0, 1fr); }
		.ear-sites { grid-column: auto; grid-row: auto; justify-self: start; }
	}
	/* the marks StatusMark does not own: the same 16px circle, a 1px line and a 10px glyph */
	.own { display: inline-flex; align-items: center; justify-content: center; width: 16px; height: 16px; border-radius: 999px; border: 1px solid var(--k-fg-subtle); color: var(--k-fg-muted); }
	.own-rb { border-color: var(--k-warning-line); color: var(--k-warning-fg); background: var(--k-warning-tint); }
</style>
