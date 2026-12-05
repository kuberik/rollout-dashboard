<svelte:options runes={true} />

<script lang="ts">
	/**
	 * R3 DEPLOY CADENCE (rollouts-alt r3). Role: the fleet's rhythm, per app, beside the lists ("which apps ship often"). This is the card main's
	 * /rollouts rail drew (RolloutsRail, removed 2026-11-30) re-hosted here, on the same model (rollouts-cadence.ts `deployCadence`: 14 day buckets
	 * from `dayDeployBuckets`, busiest app first). Proportions: Home's FleetCard rows (40px, 16px gutters, glyph + name + figure). One quiet ink,
	 * no state colour (a deploy is not good or bad news); bars are square. Capped at 6 with one fold, the same size at 10 or 1,000 apps.
	 */
	import { ChartOutline } from 'flowbite-svelte-icons';
	import Card from '$lib/components/Card.svelte';
	import AppGlyph from '$lib/components/AppGlyph.svelte';
	import { now } from '$lib/stores/time';
	import { liveSource } from '$lib/components/home/sketch/fleet-source.svelte';
	import { deployCadence } from '../rollouts-cadence';
	import { capped } from './r3-model';

	const DAYS = 14, CAP = 6;
	const src = $derived(liveSource());
	const all = $derived(src ? deployCadence(src.rollouts, $now.getTime(), DAYS) : []);
	let open = $state(false);
	const C = $derived(capped(all, CAP));
	const rows = $derived(open ? all : C.shown);
</script>

{#if all.length}
	<Card icon={ChartOutline} title="Deploy cadence" padded={false}>
		{#snippet rollup()}<span class="t-meta text-fg-subtle">last {DAYS} days</span>{/snippet}
		<ul class="cd" data-r3-cadence>
			{#each rows as a (a.app)}
				<li class="cd-r tap-zone" data-cadence-app={a.app}>
					<AppGlyph name={a.app} size={20} />
					<a href="/apps/{encodeURIComponent(a.app)}" class="tap-link cd-n">{a.app}</a>
					<span class="cd-bars" role="img" aria-label="{a.total} deploys in the last {DAYS} days">
						{#each a.counts as c, i (i)}<span class={c > 0 ? 'bg-fg-subtle' : 'bg-line-strong'} style="height: {c === 0 ? '2px' : `${Math.max(30, (c / Math.max(...a.counts)) * 100)}%`}"></span>{/each}
					</span>
					<span class="cd-t t-meta tabular-nums">{a.total}</span>
				</li>
			{/each}
		</ul>
		{#if C.more}<div class="cd-ft"><button type="button" class="btn btn-secondary btn-sm max-sm:w-full" aria-expanded={open} onclick={() => (open = !open)}>{open ? 'Show fewer' : `Show ${C.more} more`}</button></div>{/if}
	</Card>
{/if}

<style>
	.cd { list-style: none; margin: 0; padding: 0; }
	.cd-r { position: relative; display: grid; grid-template-columns: 20px minmax(0, 12rem) minmax(5.25rem, 1fr) 2rem; column-gap: 12px; align-items: center; min-height: 40px; padding: 4px 16px; border-top: 1px solid var(--k-line-subtle); }
	.cd-r:first-child { border-top: 0; }
	.cd-r:hover { background: var(--k-hover); }
	.cd-n { font-size: 14px; line-height: 20px; color: var(--k-fg); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.cd-bars { display: flex; align-items: flex-end; gap: 2px; height: 20px; min-width: 0; max-width: 20rem; }
	.cd-bars > span { flex: 1; }
	.cd-t { text-align: right; color: var(--k-fg-muted); }
	.cd-ft { display: flex; padding: 12px 16px 16px; border-top: 1px solid var(--k-line-subtle); }
</style>
