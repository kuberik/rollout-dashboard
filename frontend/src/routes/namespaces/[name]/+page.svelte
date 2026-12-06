<svelte:options runes={true} />

<script lang="ts">
	/**
	 * `/namespaces/[name]` — ONE FOCAL COLUMN (owner 2026-11-30: no right sidebar).
	 *
	 * Role: the rollouts that run in one namespace. Reference regions: `/rollouts`' list card
	 * (Card with the 47px header, one row grammar) and `/apps/[name]`'s header. Nothing here is
	 * a new component.
	 *
	 * Row: status mark (RestGlyph, the 16px column) · name · env badge · ONE state word
	 * (`nsRowWord`: Deployed / Held / Failing / Checking …) · version in mono · age. A held rollout
	 * says Held, never Deployed. The reason (a failure's category, the gate behind a hold) is the
	 * only extra line, and wraps rather than truncates. "n builds behind" is not drawn: behind is
	 * not adverse.
	 *
	 * Dropped with the rail: "How it's going" (7d deploys, failed 7d, furthest behind) and the
	 * "Recent activity" card. Every rollout's latest deploy is already its row here, and the
	 * header links to `/activity` filtered to this namespace for the rest.
	 */
	import { page } from '$app/state';
	import { createQuery } from '@tanstack/svelte-query';
	import { pollWhenHealthy, staleTimeWhenHealthy } from '$lib/api/errors';
	import ErrorState from '$lib/components/ErrorState.svelte';
	import PartialDataNotice from '$lib/components/PartialDataNotice.svelte';
	import StillTryingNotice from '$lib/components/StillTryingNotice.svelte';
	import CardSkeleton from '$lib/components/skeleton/CardSkeleton.svelte';
	import PageHeader from '$lib/components/PageHeader.svelte';
	import { rolloutsListQueryOptions, clusterInfoQueryOptions } from '$lib/api/rollouts';
	import { rolloutMatchesEnvironment, sourceClusterName, rolloutPath } from '$lib/source-dashboard';
	import { placeKeyOf } from '$lib/view-models/sites-waves';
	import { href } from '$lib/paths';
	import {
		getDisplayVersion,
		categorizeFailure,
		formatStatusTime,
		formatTimeAgo,
		detectStuck,
		formatDate
	} from '$lib/utils';
	import { getRolloutEnvironmentTheme, getEnvironmentThemeStyle } from '$lib/environment-theme';
	import { now } from '$lib/stores/time';
	import { ArrowLeftOutline, LayersSolid, RocketOutline, ChevronRightOutline } from 'flowbite-svelte-icons';
	import RestGlyph from '$lib/components/RestGlyph.svelte';
	import StuckBadge from '$lib/components/StuckBadge.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import PinBadge from '$lib/components/PinBadge.svelte';
	import BlockReason from '$lib/components/BlockReason.svelte';
	import Card from '$lib/components/Card.svelte';
	import { cardStateMark, detectRollback } from '$lib/rollout-cards';
	import { promotionBlock } from '$lib/view-models/promotion';
	import type { Rollout, Environment } from '../../../types';
	import { pageTitle } from '$lib/page-title';
	import { rolloutIdentity } from '$lib/rollout-identity';
	import { nsRowWord, reasonsOf } from './ns-row';
	import { failurePhrase } from '$lib/utils';
	import FleetGate from '$lib/components/new/FleetGate.svelte';
	import CauseText from '$lib/components/CauseText.svelte';
	import { scenarioOf } from '$lib/components/new/scenario';
	import { rolloutsPage } from '$lib/components/new/rollouts-page';


	const namespace = $derived(page.params.name as string);

	const query = createQuery(() =>
		rolloutsListQueryOptions({
			options: {
				staleTime: staleTimeWhenHealthy(10000, 30000),
				refetchInterval: pollWhenHealthy(10000, 60000)
			}
		})
	);

	const clusterQuery = createQuery(() => clusterInfoQueryOptions());
	const localClusterName = $derived<string>(clusterQuery.data?.name || '');

	const rollouts = $derived<Rollout[]>(query.data?.rollouts?.items || []);
	const environments = $derived<Environment[]>(query.data?.environments?.items || []);

	const apps = $derived.by(() => {
		const nsRollouts = rollouts.filter((r) => r.metadata?.namespace === namespace);
		return nsRollouts
			.map((r) => {
				const env = environments.find((e) => rolloutMatchesEnvironment(r, e)) || null;
				return {
					rollout: r,
					envName: env ? placeKeyOf(env, environments) : '',
					theme: getRolloutEnvironmentTheme(r, env),
					sourceCluster: sourceClusterName(r)
				};
			})
			.sort((a, b) => {
				const sa = a.rollout.status?.history?.[0]?.bakeStatus === 'Failed' ? 0 : 1;
				const sb = b.rollout.status?.history?.[0]?.bakeStatus === 'Failed' ? 0 : 1;
				if (sa !== sb) return sa - sb;
				return (a.rollout.metadata?.name || '').localeCompare(b.rollout.metadata?.name || '');
			});
	});

	const failedCount = $derived(
		apps.filter((a) => a.rollout.status?.history?.[0]?.bakeStatus === 'Failed').length
	);
	const activeCount = $derived(
		apps.filter((a) => {
			const s = a.rollout.status?.history?.[0]?.bakeStatus;
			return s === 'InProgress' || s === 'Deploying';
		}).length
	);
	const lastDeploy = $derived.by<string | null>(() => {
		let newest: string | null = null;
		for (const a of apps)
			for (const h of a.rollout.status?.history ?? []) {
				if (!h.timestamp) continue;
				if (!newest || new Date(h.timestamp).getTime() > new Date(newest).getTime())
					newest = h.timestamp;
			}
		return newest;
	});

	/** Past eight rows the card is a spreadsheet; failures sort first, so the tail is the fine ones. */
	const ROLLOUTS_SHOWN = 8;
	let rolloutsExpanded = $state(false);
	const visibleApps = $derived(rolloutsExpanded ? apps : apps.slice(0, ROLLOUTS_SHOWN));

	function previousSucceededVersion(r: Rollout | null, currentV: string | null): string | null {
		if (!r) return null;
		for (const h of r.status?.history ?? []) {
			if (h.bakeStatus !== 'Succeeded') continue;
			const v = getDisplayVersion(h.version);
			if (v && v !== currentV) return v;
		}
		return null;
	}
	/** The card's one fact, said once: the worst state in the namespace. */
	const verdict = $derived.by(() => {
		if (failedCount > 0) return { text: `${failedCount} failing`, ink: 'text-fg' };
		const held = apps.filter((a) => promotionBlock(a.rollout).blocked).length;
		if (held > 0) return { text: `${held} held`, ink: nsRowWord('Succeeded', { held: true, rolledBack: false, pinned: false, hasVersion: true }).ink /* the row word's own ink: one state, one colour */ };
		if (activeCount > 0) return { text: `${activeCount} deploying`, ink: 'text-fg-muted' };
		return { text: 'All deployed', ink: 'text-fg-muted' };
	});
	const activityHref = $derived(href(`/activity?ns=${encodeURIComponent(namespace)}`));
</script>

<svelte:head>
	<title>{pageTitle(namespace)}</title>
</svelte:head>

<div class="w-full px-4 py-6 sm:px-6">
	<PartialDataNotice
		errors={query.data?.clusterErrors ?? []}
		subject="this namespace"
		onRetry={() => query.refetch()}
		isRetrying={query.isFetching}
	/>

	{#if query.isLoading}
		<StillTryingNotice failureCount={query.failureCount} />
		<div class="mb-5 flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1" aria-hidden="true">
			<span class="skel-block h-7 w-40"></span>
			<span class="skel-block h-3.5 w-56"></span>
		</div>
		<CardSkeleton titleWidth="w-24" rollupWidth="w-32" rows={3} rowHeight={44} padded={false} />
	{:else if query.isError}
		<ErrorState
			error={query.error}
			subject="this namespace"
			backHref="/rollouts"
			backLabel="Back to all rollouts"
			onRetry={() => query.refetch()}
			isRetrying={query.isFetching}
			class="py-0"
		/>
	{:else if apps.length === 0}
		<div class="flex flex-col items-center justify-center py-20 text-center">
			<LayersSolid class="mb-3 h-10 w-10 text-fg-subtle" />
			<p class="t-ui text-fg">Namespace not found</p>
			<p class="t-meta mt-1 max-w-sm text-fg-subtle">
				No rollouts in namespace
				<code class="t-code-sm rounded-xs bg-subtle px-1">{namespace}</code>.
			</p>
			<a href={href('/rollouts')} class="nav-link mt-2">
				<ArrowLeftOutline aria-hidden="true" />
				Back to rollouts
			</a>
		</div>
	{:else}
		<FleetGate bare subject="this namespace">
			{#snippet children(ready)}
				{@const reasons = ready ? reasonsOf(rolloutsPage(scenarioOf(page.url))) : new Map()}
				<!-- The namespace's own name is the page title (Luka 2026-12-06); the crumb names it too, a detail page keeps its title. -->
				<PageHeader title={namespace} class="mb-5" metaSeparated>
					{#snippet meta()}
						<span>{apps.length} rollout{apps.length === 1 ? '' : 's'}</span>
						{#if lastDeploy}<span>last deploy {formatTimeAgo(lastDeploy, $now)}</span>{/if}
					{/snippet}
				</PageHeader>

				<Card icon={RocketOutline} title="Rollouts" padded={false} class="min-w-0">
					{#snippet rollup()}
						<span class="flex items-baseline gap-4">
							<span class="t-ui-sm whitespace-nowrap {verdict.ink}">{verdict.text}</span>
							<a href={activityHref} class="nav-link">Activity <ChevronRightOutline class="h-3.5 w-3.5" /></a>
						</span>
					{/snippet}
					<ul class="divide-y divide-line-subtle" style="--nsr-env: {visibleApps.some((x) => x.theme) ? '9rem' : '0px'}">
						{#each visibleApps as a (rolloutIdentity(a.rollout))}
							{@const latest = a.rollout.status?.history?.[0]}
							{@const status = latest?.bakeStatus || 'None'}
							{@const ver = latest?.version ? getDisplayVersion(latest.version) : null}
							{@const prevVer = status === 'Failed' && a.rollout.status?.history?.[1]?.version ? getDisplayVersion(a.rollout.status.history[1].version) : null}
							{@const stuck = detectStuck(a.rollout, { now: $now })}
							{@const appName = a.rollout.metadata?.name || ''}
							{@const block = promotionBlock(a.rollout)}
							{@const rolledBack = detectRollback(a.rollout)}
							{@const reason = reasons.get(`${a.rollout.metadata?.namespace}/${appName}`)}
							{@const mark = cardStateMark({
								rolledBack,
								pinnedVersion: a.rollout.spec?.wantedVersion ?? null,
								held: block.blocked
							})}
							{@const sw = nsRowWord(status, {
								held: block.blocked,
								rolledBack: !!rolledBack,
								pinned: !!a.rollout.spec?.wantedVersion,
								hasVersion: !!ver
							})}
							<li
								class="environment-theme-scope"
								style={a.theme ? getEnvironmentThemeStyle(a.theme) : undefined}
							>
								<div class="nsr tap-zone min-h-11 gap-x-3 gap-y-1 px-4 py-2 transition-colors hover:bg-hover">
									<RestGlyph
										bakeStatus={status}
										state={mark?.kind ?? null}
										stateWord={mark?.word ?? ''}
										timestamp={latest?.timestamp ?? null}
										now={$now.getTime()}
									/>
									<span class="nsr-name flex min-w-0 flex-wrap items-center gap-x-2">
										<a
											href={rolloutPath(
												a.sourceCluster || localClusterName,
												a.rollout.metadata?.namespace || '',
												appName
											)}
											class="tap-link t-card-title min-w-0 break-words text-fg">{appName}</a
										>
										{#if stuck}<StuckBadge reason={stuck} />{/if}
										{#if a.rollout.spec?.wantedVersion}<PinBadge
												version={a.rollout.spec.wantedVersion}
												size="xs"
											/>{/if}
									</span>
									<span class="nsr-env">
										{#if a.envName || a.theme}
											<Chip
												role="env"
												theme={a.theme}
												label={a.envName || a.theme?.label || ''}
												wide
												class="shrink-0"
											/>
										{/if}
									</span>
									<span class="nsr-br" aria-hidden="true"></span>
									<span class="nsr-word t-ui {sw.ink}" data-state-word>{sw.word}</span>
									<span class="nsr-ver t-code-sm break-all text-fg-subtle" data-ns-ver>{prevVer && ver ? `${prevVer} → ${ver}` : (ver ?? '')}</span>
									<span class="nsr-age t-meta text-fg-subtle" title={latest?.timestamp ? formatDate(latest.timestamp) : undefined}>
										{latest?.timestamp ? formatStatusTime(status, latest.timestamp, $now) : ''}
									</span>
									{#if reason?.failure}
										<!-- the words /rollouts and /activity use for the same failure (activity-kind.ts: failedHealthChecks, else failurePhrase of the bake message); the check's own line stays on hover -->
										<span class="nsr-why t-meta text-fg-subtle" title={reason.failure} data-ns-why>{(() => { const w = failurePhrase(latest?.bakeStatusMessage, { healthCheck: !!latest?.failedHealthChecks?.length }); return w[0].toUpperCase() + w.slice(1); })()}</span>
									{:else if reason?.held}
										<span class="nsr-why t-meta text-fg-subtle"
											><CauseText parts={reason.held.lead} />{reason.held.rest && /\d/.test(reason.held.rest) ? ' · ' + reason.held.rest : ''}</span
										>
									{/if}
								</div>
							</li>
						{/each}
					</ul>
					{#if !rolloutsExpanded && apps.length > ROLLOUTS_SHOWN}
						<div class="flex justify-center border-t border-line-subtle p-3">
							<button type="button" class="btn btn-secondary btn-sm" onclick={() => (rolloutsExpanded = true)}>
								Show {apps.length - ROLLOUTS_SHOWN} more
							</button>
						</div>
					{/if}
				</Card>
			{/snippet}
		</FleetGate>
	{/if}
</div>

<style>
	/* Phone: marks and words wrap as a flow. From 640px the columns are fixed and left-packed after the name: name, env badge, state word, version; age at the right edge. */
	.nsr {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
	}
	.nsr-br {
		flex-basis: 100%;
		height: 0;
	}
	.nsr-word {
		padding-left: 28px;
	}
	.nsr-age {
		margin-left: auto;
	}
	.nsr-why {
		flex-basis: 100%;
		padding-left: 28px;
	}
	@media (min-width: 640px) {
		.nsr {
			display: grid;
			/* ship-feeds AD r2: the env track collapses when no row has an env; version and age are packed after the word, the slack is the last track */
			grid-template-columns: 16px minmax(8rem, 14rem) var(--nsr-env, 9rem) 7.5rem auto auto minmax(0, 1fr);
			column-gap: 16px;
		}
		.nsr-br {
			display: none;
		}
		.nsr-word {
			padding-left: 0;
		}
		.nsr-age {
			margin-left: 0;
		}
		.nsr-why {
			grid-column: 2 / -1;
			padding-left: 0;
		}
	}
</style>
