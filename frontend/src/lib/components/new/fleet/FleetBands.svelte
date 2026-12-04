<script lang="ts">
	/**
	 * ?opt=f-bands "ENVIRONMENT BANDS" (Fleet variant 2; absorbs the env-columns idea). ROLE: the promotion path, one calm band per env in
	 * promotion order (dev, test, staging, prod). A band = a Card row: the env tag, its deploy window with the countdown, its counts at meta size
	 * (healthy · moving · failing), then its clusters as small chips (6px dot + name), trouble first. CONSTANT HEIGHT at any scale: one line of
	 * chips, the rest fold into "+N healthy". The band's tag opens /rollouts env:<tier>; a chip opens /rollouts cluster:<name>.
	 * REFERENCE: the film's environment pill row (tag + dot + word), Vercel's environments list (one row per env, its deployments as chips).
	 * A cluster that runs several envs appears in each band it runs places in (its app count there), so a band is "where this env runs".
	 */
	import Card from '$lib/components/Card.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import WaveMark from '$lib/components/WaveMark.svelte';
	import { waveMark } from '$lib/view-models/wave-mark';
	import { href as toHref } from '$lib/paths';
	import { ChevronDoubleRightOutline } from 'flowbite-svelte-icons';
	import { envTheme } from '../rollout-view';
	import { liveSource } from '$lib/components/home/sketch/fleet-source.svelte';
	import { windowsOfEnv } from './fleet-windows';
	import { inWords, rolloutsFilterHref } from './filter-head';
	import { clusterRows, byTrouble, rowDot, TIERS } from './fleet-variants';
	import type { Fleet } from './fleet-model';

	let { fleet, now = Date.now() }: { fleet: Fleet; now?: number } = $props();
	const CHIPS = 4;
	const all = $derived(clusterRows(fleet));
	const bands = $derived(
		TIERS.map((tier) => {
			const env = fleet.envs.find((e) => e.tier === tier);
			if (!env) return null;
			const rows = all.filter((r) => env.clusters.includes(r.name)).sort(byTrouble);
			const hosts = fleet.clusters.filter((c) => env.clusters.includes(c.name));
			const win = windowsOfEnv(liveSource()?.schedules, hosts, tier)[0] ?? null;
			const k = env.counts;
			/* one line of chips: CHIPS when they all fit, else CHIPS - 1 and the fold chip, so "+N" is never pushed off the line */
			const cut = rows.length > CHIPS ? CHIPS - 1 : CHIPS;
			const shown = rows.slice(0, cut);
			const rest = rows.slice(cut);
			return { tier, env, rows, shown, rest, restHealthy: rest.every((r) => r.rank === 3), win, healthy: k.rest, moving: k.moving + k.waiting, held: k.held, failing: k.failing };
		}).filter((b): b is NonNullable<typeof b> => !!b)
	);
</script>

<Card icon={ChevronDoubleRightOutline} title="Environments" padded={false} smooth={false}>
	{#snippet rollup()}<span class="fv-cell t-card-rollup tabular-nums text-fg-muted"><span><span class="text-fg">{bands.length}</span> environments</span><span aria-hidden="true">·</span><span><span class="text-fg">{fleet.clusters.length}</span> clusters</span></span>{/snippet}
	<ol class="fb-list" data-fleet-variant="f-bands">
		{#each bands as b, i (b.tier)}
			<li class="fb-band" data-fleet-band={b.tier}>
				<div class="fb-head">
					<a class="fb-tag" href={toHref(rolloutsFilterHref('env', b.tier))} aria-label="{b.tier}: its rollouts"><Chip role="env" theme={envTheme(b.tier)} label={b.tier.toUpperCase()} /></a>
					{#if b.win}
						{@const t = inWords(b.win.next, now)}
						<span class="fv-cell t-card-rollup"><WaveMark mark={waveMark([{ state: b.win.open ? 'done' : 'held' }], b.win.name)} /><span class="text-fg">{b.win.open ? 'Open' : 'Closed'}</span>{#if t}<span class="tabular-nums text-fg-muted">{b.win.open ? 'closes' : 'opens'} in {t}</span>{/if}</span>
					{:else}
						<span class="t-card-rollup text-fg-muted">No window</span>
					{/if}
				</div>
				<div class="fb-meta t-card-rollup tabular-nums text-fg-muted">
					{#if b.failing}<span class="fv-cell"><WaveMark mark={waveMark([{ state: 'failed' }], 'failing')} /><span class="text-fg">{b.failing}</span> failing</span>{/if}
					{#if b.held}<span class="fv-cell"><WaveMark mark={waveMark([{ state: 'held' }], 'held')} /><span class="text-fg">{b.held}</span> held</span>{/if}
					{#if b.moving}<span class="fv-cell"><WaveMark mark={waveMark([{ state: 'deploying' }], 'moving')} /><span class="text-fg">{b.moving}</span> moving</span>{/if}
					<span class="fv-cell"><span class="text-fg">{b.healthy}</span> healthy</span>
				</div>
				<div class="fb-chips">
					{#each b.shown as r (r.name)}<a class="fv-chip" href={toHref(r.href)} title="{r.name}: {r.word}"><WaveMark mark={waveMark([{ state: rowDot(r) }], r.name)} />{r.name}</a>{/each}
					{#if b.rest.length}<a class="fv-chip fv-chip-more" href={toHref(rolloutsFilterHref('env', b.tier))}>+{b.rest.length} {b.restHealthy ? 'healthy' : 'more'}</a>{/if}
				</div>
				{#if i < bands.length - 1}<span class="fb-arrow" aria-hidden="true"></span>{/if}
			</li>
		{/each}
	</ol>
</Card>

<style>
	.fb-list { list-style: none; margin: 0; padding: 0; }
	/* ONE ROW PER ENV, constant height: head (tag + window) | meta counts | one line of chips. Columns align down the bands. */
	.fb-band { position: relative; display: grid; grid-template-columns: 14rem 22rem minmax(0, 1fr); align-items: center; column-gap: 24px; min-height: 64px; padding: 0 16px; border-top: 1px solid var(--k-line-subtle, var(--k-line)); }
	.fb-band:first-child { border-top: 0; }
	.fb-head { display: flex; align-items: center; gap: 12px; min-width: 0; }
	.fb-tag { display: inline-flex; text-decoration: none; }
	.fb-meta { display: flex; align-items: center; gap: 12px; min-width: 0; }
	.fb-chips { display: flex; align-items: center; gap: 6px; min-width: 0; height: 28px; overflow: hidden; flex-wrap: wrap; }
	/* the promotion step: a short connector from this band's tag down into the next (the film's 1.5px connector) */
	.fb-arrow { position: absolute; left: 40px; bottom: -12px; width: 1.5px; height: 24px; background: var(--k-line-strong); z-index: 1; }
	@media (max-width: 1100px) { .fb-band { grid-template-columns: minmax(0, 1fr) auto; row-gap: 8px; padding: 12px 16px; } .fb-chips { grid-column: 1 / -1; height: auto; max-height: 28px; } }
</style>
