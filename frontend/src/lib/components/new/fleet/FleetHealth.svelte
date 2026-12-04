<svelte:options runes={true} />

<script lang="ts">
	/**
	 * FLEET v3, "f-health": is every cluster up and current, at a glance.
	 *
	 * ROLE: the infrastructure answer for an operator. A constant-size summary first (the same height at 3 clusters or 30, at 10 deploys
	 * or 1,000), then "Needs you" (absent when nothing needs a person), then two quiet lists: the clusters and the environments.
	 *
	 * WHY NO EXISTING COMPONENT FITS: nothing in the product answers "how healthy is the estate" in one place. The summary is NOT a KPI
	 * strip (FILM-BAR §8 bans them): it is one film card, "Fleet", whose header carries the rollup in the 12/500 right slot (as Builds says
	 * "7 of 7 places on the newest build") and whose body is a label/figure `dl` on hairlines, the rail card's anatomy. Figures are 14/600,
	 * the card-title role, never bigger. The deploy bars are DeployVolumeSparkline's own (square bars, the one green, 20% stubs for empty days).
	 * The two lists are Cards with the 47px header and one-line 48px rows (Builds, Health checks), the env Chip and ClusterMark of
	 * /rollouts, the StatusMark column, and `.nav-link` for the one action. PROPORTIONS borrowed from the film's Overview frame.
	 *
	 * Every count is a link into /rollouts (rolloutsHref). Each env and each cluster is drawn once in its own list; the env tags inside a
	 * cluster row say what that cluster hosts, a different fact. View-model and its tests: fleet-health.ts.
	 */
	import { ServerOutline, ExclamationCircleOutline, LayersOutline } from 'flowbite-svelte-icons';
	import Card from '$lib/components/Card.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import StatusMark from '$lib/components/StatusMark.svelte';
	import ClusterMark from '$lib/components/ClusterMark.svelte';
	import { href } from '$lib/paths';
	import { envTheme } from '../rollout-view';
	import { clusterWord, type Fleet } from './fleet-model';
	import { needsRows, summary, placesWord, regionsWord, clusterMark, lastContact, WORST_MARK } from './fleet-health';

	let { fleet }: { fleet: Fleet } = $props();

	const now = new Date();
	const S = $derived(summary(fleet));
	const needs = $derived(needsRows(fleet, now));
	const FOLD = 8;
	let all = $state(false);
	const shown = $derived(all ? fleet.clusters : fleet.clusters.slice(0, FOLD));
</script>

<div class="fh-root flex min-w-0 flex-col gap-4" data-fleet-health>
	<Card title="Fleet" icon={ServerOutline} verdict={S.rollup}>
		<p class="fh-line t-meta text-fg-muted" data-fh-facts>
			<a href={href('/rollouts')}><span class="tabular-nums">{S.up}</span> clusters up</a>
			<span aria-hidden="true">·</span>
			<a href={href('/rollouts')}><span class="tabular-nums">{S.envs}</span> {S.envs === 1 ? 'env' : 'envs'}</a>
			<span aria-hidden="true">·</span>
			<a href={href('/rollouts')}><span class="tabular-nums">{S.apps}</span> apps</a>
			<span aria-hidden="true">·</span>
			<a href={href('/activity')}><span class="tabular-nums">{S.perDay.toLocaleString('en-US')}</span> deploys/day</a>
			<span aria-hidden="true">·</span>
			<a href={href('/rollouts?state=failing')}><span class="tabular-nums">{S.failRate}</span> failed</a>
			{#if S.behind}
				<span aria-hidden="true">·</span>
				<a href="#needs-you"><span class="tabular-nums">{S.behind}</span> {S.behind === 1 ? 'controller' : 'controllers'} behind</a>
			{/if}
		</p>
	</Card>

	{#if needs.length}
		<Card id="needs-you" title="Needs you" icon={ExclamationCircleOutline} verdict={String(needs.length)} padded={false}>
			<ul class="divide-y divide-line" data-fh-needs>
				{#each needs as r (r.key)}
					<li class="fh-need">
						<span class="fh-need-mark"><StatusMark state={r.mark} label={r.word} /></span>
						<span class="fh-need-name min-w-0"><ClusterMark name={r.cluster} class="text-fg" /></span>
						<span class="fh-need-word t-ui-sm text-fg-muted">{r.word}{#if r.since}<span class="text-fg-subtle"> · {r.since}</span>{/if}</span>
						<a class="nav-link fh-need-act" href={href(r.href)}>Open cluster ›</a>
					</li>
				{/each}
			</ul>
		</Card>
	{/if}

	<div class="fh-sections" data-layout="sections">
		<Card title="Clusters" icon={ServerOutline} verdict={String(fleet.clusters.length)} padded={false}>
			<ul class="divide-y divide-line" data-fh-clusters>
				{#each shown as c (c.name)}
					{@const seen = lastContact(c, now)}
					<li class="fh-row fh-cl">
						<span class="fh-a"><StatusMark state={clusterMark(c)} label={clusterWord(c)} /></span>
						<a class="fh-b t-ui truncate text-fg" href={href(c.href)}>{c.name}</a>
						<span class="fh-c t-label inline-flex h-5 items-center rounded-xs border border-line px-1.5 text-fg-muted">{c.role}</span>
						<span class="fh-d flex min-w-0 flex-wrap items-center gap-1">
							{#each c.envs as e (e.tier)}<a href={href(`/rollouts?env=${encodeURIComponent(e.tier)}`)} aria-label="{e.tier} on {c.name}"><Chip role="env" theme={envTheme(e.tier)} label={e.tier} /></a>{/each}
						</span>
						<a class="fh-e t-meta tabular-nums text-fg-muted" href={href(c.rolloutsHref)}>{placesWord(c.places)}</a>
						<span class="fh-f t-ui-sm text-fg-subtle">{seen ?? ''}</span>
					</li>
				{/each}
			</ul>
			{#if fleet.clusters.length > FOLD}
				<div class="border-t border-line p-3">
					<button type="button" class="btn btn-secondary" onclick={() => (all = !all)} aria-expanded={all}>{all ? 'Show fewer' : `Show ${fleet.clusters.length - FOLD} more`}</button>
				</div>
			{/if}
		</Card>

		<Card title="Environments" icon={LayersOutline} verdict={String(fleet.envs.length)} padded={false}>
			<ul class="divide-y divide-line" data-fh-envs>
				{#each fleet.envs as e (e.tier)}
					<li class="fh-row fh-en">
						<a class="fh-a" href={href(e.rolloutsHref)} aria-label="Open {e.tier}"><Chip role="env" theme={envTheme(e.tier)} label={e.tier} /></a>
						<span class="fh-b flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
							{#each e.clusters as n (n)}<a href={href(`/fleet/clusters/${encodeURIComponent(n)}`)} class="min-w-0 text-fg-muted"><ClusterMark name={n} /></a>{/each}
						</span>
						<span class="fh-c t-meta tabular-nums text-fg-muted">{e.regions.length ? regionsWord(e.regions.length) : ''}</span>
						<a class="fh-e t-meta tabular-nums text-fg-muted" href={href(e.rolloutsHref)}>{placesWord(e.places)}</a>
						<span class="fh-f"><StatusMark state={WORST_MARK[e.worst]} label={e.worst === 'ok' ? undefined : e.worst} /></span>
					</li>
				{/each}
			</ul>
		</Card>
	</div>
</div>

<style>
	/* summary: one quiet meta line under the rollup; each count is a link, the line wraps on a phone */
	.fh-line { display: flex; flex-wrap: wrap; align-items: center; column-gap: 8px; margin: 0; }
	.fh-line a { display: inline-flex; align-items: center; gap: 4px; min-height: 24px; color: inherit; text-decoration: underline; text-decoration-color: transparent; text-underline-offset: 3px; }
	@media (max-width: 639px) { .fh-line { row-gap: 0; } .fh-line a, .fh-cl .fh-b, .fh-cl .fh-e, .fh-en .fh-e, .fh-en .fh-b a { min-height: 44px; display: inline-flex; align-items: center; } }
	.fh-line a:hover { text-decoration-color: currentColor; }

	/* needs you: mark, cluster, word and since, action; the phone stacks the word under the name */
	.fh-need { display: grid; grid-template-columns: 16px minmax(0, 1fr) auto auto; align-items: center; column-gap: 12px; min-height: 48px; padding: 0 16px; }
	.fh-need-act { justify-self: end; min-height: 44px; }
	@container (max-width: 560px) {
		.fh-need { grid-template-columns: 16px minmax(0, 1fr) auto; grid-template-areas: 'm n a' '. w a'; padding-block: 6px; row-gap: 0; }
		.fh-need-mark { grid-area: m; } .fh-need-name { grid-area: n; } .fh-need-word { grid-area: w; } .fh-need-act { grid-area: a; }
	}

	/* the two lists share the width fluidly at >= 1080 and stack below */
	.fh-sections { display: grid; gap: 16px; grid-template-columns: minmax(0, 1fr); }
	.fh-root { container-type: inline-size; }
	.fh-sections > :global(*) { min-width: 0; }
	@container (min-width: 1080px) { .fh-sections { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); } }

	.fh-row { display: grid; align-items: center; column-gap: 12px; min-height: 48px; padding: 0 16px; }
	.fh-cl { grid-template-columns: 16px minmax(0, max-content) auto minmax(0, 1fr) auto 4.5rem; }
	.fh-en { grid-template-columns: auto minmax(0, 1fr) auto auto 16px; }
	.fh-e, .fh-b { min-width: 0; }
	.fh-f { text-align: right; justify-self: end; }
	.fh-cl .fh-b { padding-block: 0; }
	@container (max-width: 560px) {
		/* phone: name row, then the env tags (clusters) or the clusters (envs) under it; places stay on the right */
		.fh-cl { grid-template-columns: 16px minmax(0, 1fr) auto auto; grid-template-areas: 'a b c e' '. d d f'; padding-block: 8px; row-gap: 6px; }
		.fh-cl .fh-a { grid-area: a; } .fh-cl .fh-b { grid-area: b; } .fh-cl .fh-c { grid-area: c; } .fh-cl .fh-d { grid-area: d; } .fh-cl .fh-e { grid-area: e; } .fh-cl .fh-f { grid-area: f; }
		.fh-en { grid-template-columns: auto minmax(0, 1fr) auto 16px; grid-template-areas: 'a e e f' 'b b c c'; padding-block: 8px; row-gap: 6px; }
		.fh-en .fh-a { grid-area: a; } .fh-en .fh-b { grid-area: b; } .fh-en .fh-c { grid-area: c; justify-self: end; } .fh-en .fh-e { grid-area: e; justify-self: end; } .fh-en .fh-f { grid-area: f; }
	}
</style>
