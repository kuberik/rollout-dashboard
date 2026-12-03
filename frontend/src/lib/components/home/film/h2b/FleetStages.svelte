<svelte:options runes={true} />

<script lang="ts">
	/**
	 * FLEET, TAKE H2A: THE STAGE LINE (exp/home-h2). Question: "is anything wrong elsewhere, and where along the pipeline?". The four
	 * stages as Environments ?opt=e2 draws them, cut to Home's size: env badge, a 40px ring gauge (the stage's apps split by state;
	 * settled spends no hue) with the stage's worst mark in its centre, one count under it. Then at most three rows that need a look and
	 * "View all". Model: stage-model.ts `stageSummaries` (unchanged), fleet-summary.ts `lookRows`.
	 */
	import { GridOutline } from 'flowbite-svelte-icons';
	import Card from '$lib/components/Card.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import StatusMark from '$lib/components/StatusMark.svelte';
	import { envTheme } from '$lib/components/new/rollout-view';
	import { environmentsPipeline } from '$lib/components/new/env/pipeline';
	import { stageSummaries, arcsOf, SEG_COLOR } from '$lib/components/new/env/stage-model';
	import { fleetStates, lookRows } from './fleet-summary';
	import FleetLookRows from './FleetLookRows.svelte';
	import type { HomeState } from '$lib/components/new/data';
	import type { HomeFilm } from '../home-film';
	let { hs, F }: { hs: HomeState; F: HomeFilm } = $props();
	const P = $derived(environmentsPipeline(hs));
	const stages = $derived(stageSummaries(P));
	const S = $derived(fleetStates(P));
	const look = $derived(lookRows(F.fleet.trouble));
	const R = 16, W = 4, C = 2 * Math.PI * R;
	const label = (s: (typeof stages)[number]) => (s.tallies[0]?.kind === 'healthy' ? 'Healthy' : s.tallies[0]?.text ?? '');
</script>

<Card icon={GridOutline} title="Fleet" padded={false}>
	{#snippet rollup()}<span class="t-meta tabular-nums text-fg-subtle" data-fleet-rollup>{S.total} apps</span>{/snippet}
	<ol class="fs m-0 list-none" data-layout="canvas" data-fleet-stages>
		{#each stages as s (s.tier)}
			<li class="fs-st">
				<a class="fs-a" href={s.href} title={s.tallies.map((t) => t.text).join(' · ')} data-stage={s.tier}>
					<Chip role="env" theme={envTheme(s.tier)} label={s.tier} wide />
					<span class="fs-g">
						<svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r={R} fill="none" stroke-width={W} class="trk" />
							<g transform="rotate(-90 20 20)">{#each arcsOf(s.parts, C, 2) as a (a.kind)}<circle cx="20" cy="20" r={R} fill="none" stroke-width={W} stroke={SEG_COLOR[a.kind]} stroke-dasharray="{a.len} {C}" stroke-dashoffset={a.offset} />{/each}</g></svg>
						{#if s.mark && s.mark !== 'passed'}<span class="fs-c"><StatusMark state={s.mark} /></span>{/if}
					</span>
					<span class="fs-n tabular-nums">{label(s)}</span>
				</a>
			</li>
		{/each}
	</ol>
	<FleetLookRows rows={look} builds={F.fleetBuilds} all="View all on Rollouts ›" />
</Card>

<style>
	.fs { position: relative; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); padding: 16px 8px 20px; }
	.fs::before { content: ''; position: absolute; left: 12.5%; right: 12.5%; top: calc(16px + 8px + 20px + 8px + 20px); height: 1px; background: var(--k-line-strong); }
	.fs-st { position: relative; display: flex; justify-content: center; min-width: 0; }
	.fs-a { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 8px; border-radius: 8px; min-width: 0; }
	.fs-a:hover { background: var(--k-hover); }
	.fs-a:focus-visible { outline: 2px solid var(--focus-ring-color); outline-offset: 2px; }
	.fs-g { position: relative; width: 40px; height: 40px; border-radius: 999px; background: var(--k-surface); }
	.fs-g svg { display: block; width: 40px; height: 40px; }
	.trk { stroke: var(--k-line); }
	.fs-c { position: absolute; inset: 0; display: grid; place-items: center; }
	.fs-n { font-size: 12px; font-weight: 500; color: var(--k-fg-muted); white-space: nowrap; }
</style>
