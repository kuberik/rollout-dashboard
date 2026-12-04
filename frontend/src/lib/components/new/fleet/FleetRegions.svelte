<script lang="ts">
	/**
	 * ?opt=f-regions "WHERE THINGS RUN" (Fleet variant 3). ROLE: answer "where does prod run, and is a region in trouble?" Not a map: three
	 * equal fluid sections (EU / US / APAC, data-layout="sections"), each a Card whose rollup is the region's worst state in one dot + word,
	 * rows = its clusters, trouble first: dot · name · env tag · state word · app count. A region holds at most 8 rows; the rest fold into
	 * "+N healthy" (constant size at 50 clusters). The hub sits in its own region with a HUB tag. Every name opens /rollouts cluster:<name>.
	 * REFERENCE: status pages' per-region groups (AWS Health, Vercel's regions), the film's 47px card + 40px one-line rows.
	 */
	import Card from '$lib/components/Card.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import WaveMark from '$lib/components/WaveMark.svelte';
	import { waveMark } from '$lib/view-models/wave-mark';
	import { href as toHref } from '$lib/paths';
	import { GlobeOutline } from 'flowbite-svelte-icons';
	import { envTheme } from '../rollout-view';
	import { clusterRows, byTrouble, rowDot, REGION_GROUPS } from './fleet-variants';
	import type { Fleet } from './fleet-model';

	let { fleet }: { fleet: Fleet } = $props();
	const CAP = 8;
	const NAME = { EMEA: 'EMEA', Americas: 'Americas', APAC: 'Asia Pacific' } as const;
	const all = $derived(clusterRows(fleet));
	const regions = $derived(
		REGION_GROUPS.map((g) => {
			const rows = all.filter((r) => r.group === g).sort(byTrouble);
			const worst = rows[0] ?? null;
			const trouble = rows.filter((r) => r.rank <= 1).length;
			const prod = rows.filter((r) => r.tier === 'prod').length;
			return { g, rows: rows.slice(0, rows.length > CAP ? CAP - 1 : CAP), rest: rows.length > CAP ? rows.slice(CAP - 1) : [], trouble, prod, worst, total: rows.length };
		}).filter((x) => x.total)
	);
</script>

<div class="fr-grid" data-layout="sections" data-fleet-variant="f-regions">
	{#each regions as R (R.g)}
		<Card icon={GlobeOutline} title={NAME[R.g]} padded={false} smooth={false}>
			{#snippet rollup()}<span class="fv-cell t-card-rollup tabular-nums text-fg-muted">{#if R.trouble}<WaveMark mark={waveMark([{ state: R.worst && R.worst.rank === 0 ? 'failed' : 'held' }], R.g)} /><span class="text-fg">{R.trouble}</span> to fix<span aria-hidden="true">·</span>{/if}<span class="text-fg">{R.prod}</span> prod<span aria-hidden="true">·</span><span class="text-fg">{R.total}</span> clusters</span>{/snippet}
			<ul class="fv-list" data-fleet-region={R.g}>
				{#each R.rows as r (r.name)}
					<li>
						<a class="fv-row fr-row" href={toHref(r.href)} data-fleet-row={r.name}>
							<span class="fv-cell"><WaveMark mark={waveMark([{ state: rowDot(r) }], r.name)} /><span class="t-ui truncate text-fg">{r.name}</span></span>
							<span class="fv-cell">{#if r.tier === 'hub'}<span class="t-chip fr-hub">Hub</span>{:else}<Chip role="env" theme={envTheme(r.tier)} label={r.tier.toUpperCase()} />{/if}</span>
							<span class="fv-cell t-card-rollup text-fg">{r.word}</span>
							<span class="fv-cell t-card-rollup justify-end tabular-nums text-fg-muted">{r.tier === 'hub' ? '' : `${r.apps} app${r.apps === 1 ? '' : 's'}`}</span>
						</a>
					</li>
				{/each}
				{#if R.rest.length}<li class="fv-row fr-row"><span class="t-card-rollup text-fg-muted" title={R.rest.map((r) => r.name).join(', ')}>+{R.rest.length} {R.rest.every((r) => r.rank === 3) ? 'healthy' : 'more'}</span></li>{/if}
			</ul>
		</Card>
	{/each}
</div>

<style>
	.fr-grid { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; align-items: start; }
	@media (min-width: 1100px) { .fr-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
	.fr-row { grid-template-columns: minmax(0, 1.5fr) auto minmax(0, 1fr) 3.5rem; }
	.fr-hub { display: inline-flex; align-items: center; height: 20px; padding: 0 6px; border: 1px solid var(--k-line-strong); border-radius: 4px; color: var(--k-fg-muted); text-transform: uppercase; letter-spacing: 0.06em; }
</style>
