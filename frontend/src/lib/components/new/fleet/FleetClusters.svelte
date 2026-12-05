<svelte:options runes={true} />

<script lang="ts">
	/**
	 * FLEET v2, cluster-led. Role: answer "is every cluster up and current?" cluster by cluster.
	 * Reference regions: the film's Builds card (47px header, 14/600 title, 12/500 right rollup, one line per row) for the Card,
	 * the Environments page's env tags (Chip role="env") for tiers. The 7-day trend is a count plus a failed mark and a % at 12/500 (no chart, film audit).
	 * New by design: the facts dl (no reference lists machine facts; it borrows the rail card's dl label/value rhythm) and the
	 * "N behind" version pair (two mono tags and an arrow, instead of a sentence).
	 * A problem cluster is a full Card; healthy clusters are ONE "Healthy" Card, one list, never split into columns.
	 * Facts that have no API come only from `c.facts`; null = those rows are omitted.
	 */
	import { ServerOutline, ArrowRightOutline } from 'flowbite-svelte-icons';
	import Card from '$lib/components/Card.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import StatusMark from '$lib/components/StatusMark.svelte';
	import ClusterMark from '$lib/components/ClusterMark.svelte';
	import { href } from '$lib/paths';
	import { now } from '$lib/stores/time';
	import { formatTimeAgoCompact } from '$lib/utils';
	import { envTheme } from '../rollout-view';
	import type { Fleet, FleetCluster } from './fleet-model';
	import { splitClusters, rollupWord, clusterMarkState, appCounts, kuberikVersions, versionLine, failPct, deployTotal, plural } from './fleet-clusters';

	let { fleet }: { fleet: Fleet } = $props();
	const split = $derived(splitClusters(fleet));
	const ago = (c: FleetCluster) => (c.lastSeen ? formatTimeAgoCompact(c.lastSeen, $now) : null);
	const lastKnown = (c: FleetCluster) => c.reach !== 'ok' || c.stale;
</script>

<div class="fl-stack" data-fleet-v2>
	{#each split.problem as c (c.name)}
		{@const kv = kuberikVersions(c)}
		<Card icon={ServerOutline} title={c.name} titleHref={href(c.href)} padded={false} class="fl-card">
			{#snippet rollup()}
				<span class="fl-tag">{c.role}</span>
				{#if clusterMarkState(c)}<StatusMark state={clusterMarkState(c)!} />{/if}
				<span class="t-ui-sm text-fg-muted" data-rollup>{rollupWord(c, $now)}</span>
			{/snippet}
			<div class="fl-body">
				<dl class="fl-facts">
					{#if c.facts}
						<div><dt>Kubernetes</dt><dd>{c.facts.k8s}</dd></div>
						<div><dt>Flux</dt><dd>{c.facts.flux}{c.facts.fluxSuspended ? ' · suspended' : ''}</dd></div>
						{#if kv}
							<div>
								<dt>kuberik</dt>
								<dd class="flex items-center gap-1.5">
									{#if 'only' in kv}<span class="fl-ver">{kv.only}</span>
									{:else}<span class="fl-ver fl-ver-old">{kv.from}</span><ArrowRightOutline class="h-3 w-3 shrink-0 text-fg-subtle" aria-label="to" /><span class="fl-ver">{kv.to}</span>{/if}
								</dd>
							</div>
						{/if}
						{#if c.facts.nodes != null}<div><dt>Nodes</dt><dd>{c.facts.nodes}</dd></div>{/if}
					{/if}
					{#if ago(c)}<div><dt>Last contact</dt><dd>{ago(c)} ago</dd></div>{/if}
				</dl>
				<dl class="fl-facts" aria-label="Environments">
					{#each c.envs as e (e.tier)}
						<div>
							<dt><a class="fl-env" href={href(`/rollouts?cluster=${encodeURIComponent(c.name)}&env=${encodeURIComponent(e.tier)}`)}><Chip role="env" theme={envTheme(e.tier)} label={e.tier} wide /></a></dt>
							<dd>{plural(e.places, 'place')}{lastKnown(c) ? ' · last known' : ''}</dd>
						</div>
					{/each}
					<div>
						<dt>Deploys · 7d</dt>
						<dd class="flex items-center gap-2">
							{#if failPct(c) > 0}<StatusMark state="failed" /><span class="t-ui-sm text-fg-muted">{failPct(c)}% failed</span>{/if}
							<span>{deployTotal(c)}</span>
						</dd>
					</div>
				</dl>
			</div>
			<div class="fl-foot">
				<a class="nav-link t-meta" href={href(c.rolloutsHref)}>{c.places} places · {c.apps} apps{appCounts(c) ? ` · ${appCounts(c)}` : ''}{lastKnown(c) ? ' · last known' : ''}</a>
			</div>
		</Card>
	{/each}

	{#if split.healthy.length}
		<Card icon={ServerOutline} title="Healthy" verdict={plural(split.healthy.length, 'cluster')} padded={false} class="fl-card">
			<ul class="fl-list">
				{#each split.healthy as c (c.name)}
					<li class="fl-row" data-cluster={c.name}>
						<a class="fl-name" href={href(c.href)}><ClusterMark name={c.name} class="t-ui text-fg" /></a>
						<span class="fl-tag">{c.role}</span>
						<span class="fl-row-envs">
							{#each c.envs as e (e.tier)}<Chip role="env" theme={envTheme(e.tier)} label={e.tier} wide />{/each}
						</span>
						{#if versionLine(c)}<span class="fl-vline t-code-sm text-fg-muted">{versionLine(c)}</span>{/if}
						<a class="fl-places nav-link t-meta" href={href(c.rolloutsHref)}>{plural(c.places, 'place')}</a>
					</li>
				{/each}
			</ul>
		</Card>
	{/if}
</div>
