<svelte:options runes={true} />

<script lang="ts">
	/**
	 * CHANGES ?opt=by-app (alias team-rows): the apps of everyone else's changes as ONE Card titled "Apps" (Luka: nothing is called Team) of one-line app rows (Luka 2026-12-04: the repo cards are "neither pretty nor useful").
	 * ROLE: "which of the other apps are stopped, which are moving". REFERENCE: the Apps f3 row (apps/AppLine.svelte: 14/500 name, 12 meta,
	 * hairline-free rows with a hover wash, one 16px status column) inside the Card with the 47px header + right rollup (ChangesPlumbBefore's
	 * "In flight"). WHY NOT AppLine: it draws a held or a failing app with a cause column; a team row has an env strip and counts instead.
	 * One line per app: [16px state mark] [20px glyph] name ...... DEV mark  STAGING mark  PROD mark ...... counts (fixed right track).
	 * The tags are the film's caps tags (11/600, 0.06em); the marks are WaveMark, the only coloured things. Stopped apps first; bounded:
	 * 12 rows, then ONE fold row ("N more apps") that opens the next 12 and links the full list (/apps).
	 * Phone: the strip stays one line under the name, the counts sit with it; tags never wrap alone.
	 */
	import { GridOutline, ChevronDownOutline } from 'flowbite-svelte-icons';
	import Card from '$lib/components/Card.svelte';
	import AppGlyph from '$lib/components/AppGlyph.svelte';
	import StatusMark from '$lib/components/StatusMark.svelte';
	import WaveMark from '$lib/components/WaveMark.svelte';
	import { changesPage, classifyChanges } from './changes-page';
	import { teamRows, teamRowsSplit, type TeamRow } from './changes-team-rows';
	import type { PageProps } from './pages';

	let { state: hs }: PageProps = $props();
	const P = $derived(changesPage(hs));
	const rows = $derived(teamRows(classifyChanges(hs).teamP));
	let batches = $state(0);
	const S = $derived(teamRowsSplit(rows, batches));
	const rollupText = $derived([`${rows.length} ${rows.length === 1 ? 'app' : 'apps'}`, ...P.teamRollup.map((x) => (typeof x === 'string' ? x : x.text)).filter((t) => !/\b(person|people)\b/.test(t))].join(' · '));

	/** the row's own mark: its worst change's state, in StatusMark's family (a moving app is the turning arc, a calm one the rest dot) */
	function lead(r: TeamRow): { state: 'failed' | 'approval' | 'held' | 'deploying' | 'checking' | 'newest'; yours: boolean; recovered: boolean } {
		const w = r.lead.state;
		const state = w === 'approval-yours' ? 'approval' : w === 'healthy' || w === 'landed' ? 'newest' : w;
		return { state, yours: w === 'approval-yours', recovered: r.lead.recovered };
	}
</script>

{#if rows.length}
	<section id="team" data-section="team" data-team-opt="ChangesTeamRows" data-state={hs}>
		<Card icon={GridOutline} title="Apps" padded={false}>
			{#snippet rollup()}<span class="t-card-rollup tabular-nums text-fg-subtle">{rollupText}</span>{/snippet}
			<div class="ctr-cq">
				<ul class="ctr" data-team-rows>
					{#each S.shown as r (r.app)}
						{@const l = lead(r)}
						<li class="ctr-row tap-zone" data-app-card={r.app} data-stopped={r.stopped || undefined}>
							<span class="ctr-st"><StatusMark state={l.state} yours={l.yours} recovered={l.recovered} /></span>
							<AppGlyph name={r.app} size={20} class="ctr-glyph" />
							<a href={r.href} class="ctr-name tap-link">{r.app}</a>
							<span class="ctr-strip" data-strip>
								{#each r.marks as m (m.tier)}
									<span class="ctr-env" data-tier={m.tier} title="{m.tier}: {m.word}"><span class="ctr-tag">{m.tier}</span>{#if m.mark}<WaveMark mark={m.mark} />{/if}</span>
								{/each}
							</span>
							<span class="ctr-counts" data-counts>{r.counts}</span>
						</li>
					{/each}
				</ul>
				{#if S.more > 0}
					<div class="ctr-fold" data-team-fold>
						<button type="button" class="btn btn-secondary" onclick={() => batches++} data-fold-more><ChevronDownOutline class="h-4 w-4" aria-hidden="true" />{S.more} more {S.more === 1 ? 'app' : 'apps'}</button>
						<a href="/apps" class="btn btn-secondary" data-fold-all>All apps</a>
					</div>
				{/if}
			</div>
		</Card>
	</section>
{/if}

<style>
	section { scroll-margin-top: 16px; }
	.ctr-cq { container-type: inline-size; min-width: 0; }
	.ctr { list-style: none; margin: 0; padding: 4px 0; }
	/* [16 mark] [20 glyph] [name] [strip, fixed] [counts, fixed right track]: every column at one x down the list */
	.ctr-row { display: grid; grid-template-columns: 16px 20px minmax(0, 1fr) max-content 200px; column-gap: 12px; align-items: center; min-height: 48px; padding: 4px 16px; }
	.ctr-row:hover { background: var(--k-hover); }
	.ctr-name { font-size: 14px; line-height: 20px; font-weight: 500; color: var(--k-fg); text-decoration: none; overflow-wrap: anywhere; min-width: 0; }
	.ctr-strip { display: inline-flex; align-items: center; gap: 16px; white-space: nowrap; }
	.ctr-env { display: inline-flex; align-items: center; gap: 4px; }
	.ctr-tag { font-size: 11px; line-height: 16px; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; color: var(--k-fg-muted); }
	.ctr-counts { font-size: 12px; line-height: 16px; font-weight: 500; color: var(--k-fg-muted); text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
	.ctr-fold { display: flex; flex-wrap: wrap; gap: 8px; padding: 12px 16px; border-top: 1px solid var(--k-line); }
	.ctr-fold :global(.btn:focus-visible) { outline: 2px solid var(--focus-ring-color, var(--k-active)); outline-offset: 2px; }
	@container (max-width: 640px) {
		/* phone: mark · glyph · name on line one; the strip and the counts share line two, under the name (the strip never wraps) */
		.ctr-row { grid-template-columns: 16px 20px minmax(0, 1fr); row-gap: 4px; padding: 8px 12px; min-height: 56px; }
		.ctr-strip { grid-column: 3; grid-row: 2; }
		.ctr-counts { grid-column: 3; grid-row: 3; text-align: left; white-space: normal; }
		.ctr-fold :global(.btn) { min-height: 44px; flex: 1; }
	}
</style>
