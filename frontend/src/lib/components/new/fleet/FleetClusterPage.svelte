<svelte:options runes={true} />

<script lang="ts">
	/**
	 * /fleet/clusters/<name>: THE CLUSTER PAGE (proof B for Luka's "dedicated page or a filtered /rollouts?" question).
	 * Role: the one object that has facts a rollout list cannot carry (reachable since when, versions, Flux, windows) and the one place a
	 * dead cluster is SAID instead of drawn as an empty list. Reference regions: the film's object header (24px mark + 24/600 name + caps chip,
	 * as the app detail head), the Card with the 47px header for the facts (label/value rows at 48, like the rollout rail `dl`), and the
	 * /rollouts list itself, embedded with `fixedCluster` (Rollouts.svelte), never re-implemented, so counts cannot drift.
	 * New by design: the one-line "hosts" strip (env chips with place counts) and the version-arrow chips; both reuse Chip and the t-* roles.
	 * The head holds a server glyph, not ClusterMark (that mark prints the name once more); the navbar crumb says "Fleet".
	 */
	import { ServerOutline, ArrowRightOutline } from 'flowbite-svelte-icons';
	import { page } from '$app/state';
	import Card from '$lib/components/Card.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import NotFound from '$lib/components/NotFound.svelte';
	import Rollouts from '../Rollouts.svelte';
	import { scenarioOf } from '../scenario';
	import { envTheme } from '../rollout-view';
	import { liveSource } from '$lib/components/home/sketch/fleet-source.svelte';
	import { formatTimeAgoCompact } from '$lib/utils';
	import { href } from '$lib/paths';
	import { createFleet } from './fleet-source.svelte';
	import { windowsOf, scheduleKey } from './fleet-windows';
	let { name }: { name: string } = $props();
	const src = createFleet();
	const c = $derived(src.fleet?.clusters.find((x) => x.name === name) ?? null);
	const f = $derived(c?.facts ?? null);
	const wins = $derived(c ? windowsOf(liveSource()?.schedules, scheduleKey(c), c.name) : []);
	const state = $derived.by(() => {
		if (!c) return null;
		if (c.reach === 'unreachable') return { word: 'unreachable', role: 'issue' as const };
		if (c.reach === 'slow') return { word: 'slow', role: 'held' as const };
		if (f?.fluxSuspended) return { word: 'flux suspended', role: 'held' as const };
		return { word: 'healthy', role: 'ready' as const };
	});
	const since = $derived(c?.lastSeen ? formatTimeAgoCompact(c.lastSeen) : '');
	let allRegions = $state(false);
	const regions = $derived(!c ? [] : allRegions ? c.regions : c.regions.slice(0, 8));
</script>

<div class="w-full px-4 py-6 sm:px-6" data-fleet-page data-fleet-cluster={name}>
	{#if !c}
		{#if !src.loading}
			<NotFound eyebrow="Cluster" title={name} headline="This cluster does not exist" nextStep="It is not one of the clusters this hub reports." backHref={href('/rollouts')} backLabel="Back to rollouts" />
		{/if}
	{:else}
		<div class="flex min-w-0 flex-col gap-6">
			<header class="flex min-w-0 flex-col gap-3">
				<div class="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
					<span class="fd-glyph" aria-hidden="true"><ServerOutline class="h-4 w-4" /></span>
					<h1 class="t-title min-w-0 break-words text-fg">{c.name}</h1>
					<span class="fd-tag">{c.role}</span>
					{#if state}<Chip role={state.role} label={state.word} class="shrink-0" />{/if}
					{#if c.reach === 'unreachable' && since}<span class="t-meta text-fg-subtle">last seen {since}</span>{/if}
				</div>
				{#if c.envs.length}
					<div class="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2" data-fleet-hosts>
						{#each c.envs as e (e.tier)}
							<a href={href(`/rollouts?cluster=${encodeURIComponent(c.name)}&env=${encodeURIComponent(e.tier)}`)} class="fd-host" aria-label="{e.tier}, {e.places} places">
								<Chip role="env" theme={envTheme(e.tier)} label={e.tier} wide /><span class="t-ui-sm text-fg-muted">{e.places}</span>
							</a>
						{/each}
					</div>
				{/if}
			</header>

			{#if f || c.regions.length || wins.length}
				<Card title="Cluster" icon={ServerOutline} padded={false}>
					<dl class="fd-dl">
						{#if f}
							<div class="fd-row"><dt>Kubernetes</dt><dd><span class="fd-ver">{f.k8s}</span></dd></div>
							<div class="fd-row"><dt>Flux</dt><dd><span class="fd-ver">{f.flux}</span></dd></div>
							<div class="fd-row"><dt>kuberik</dt><dd>
								{#if f.kuberik !== f.kuberikLatest}<span class="fd-ver">{f.kuberik}</span><ArrowRightOutline class="h-3 w-3 text-fg-subtle" aria-hidden="true" /><span class="fd-ver fd-ver-to">{f.kuberikLatest}</span>{:else}<span class="fd-ver">{f.kuberik}</span>{/if}
							</dd></div>
							{#if c.reach === 'ok' && since}<div class="fd-row"><dt>Last contact</dt><dd>{since} ago</dd></div>{/if}
							<div class="fd-row"><dt>Nodes</dt><dd>{f.nodes}</dd></div>
						{/if}
						{#if c.regions.length}
							<div class="fd-row fd-wrap"><dt>Regions</dt><dd class="fd-regions">
								{#each regions as r (r)}<span>{r}</span>{/each}
								{#if c.regions.length > 8}<button type="button" class="btn btn-secondary btn-sm" onclick={() => (allRegions = !allRegions)}>{allRegions ? 'Fewer' : `+${c.regions.length - 8} more`}</button>{/if}
							</dd></div>
						{/if}
						{#if wins.length}
							<div class="fd-row fd-wrap"><dt>Deploy windows</dt><dd class="fd-regions">
								{#each wins as w (w.name + (w.env ?? ''))}<span>{w.name} · {w.open ? 'open' : 'closed'}</span>{/each}
							</dd></div>
						{/if}
					</dl>
				</Card>
			{/if}

			<!-- the /rollouts list, scoped to this cluster; its own padding is dropped (fixedCluster) -->
			<Rollouts state={scenarioOf(page.url)} fixedCluster={c.name} />
		</div>
	{/if}
</div>
