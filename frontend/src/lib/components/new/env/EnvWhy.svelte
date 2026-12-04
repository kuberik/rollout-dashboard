<svelte:options runes={true} />

<script lang="ts">
	/**
	 * ONE ENVIRONMENT, ?opt=why (envs-r10, 2026-12-04; .work/envs-r10/env-page/SPEC.md, ENVIRONMENTS-WHY.md "Why visit one env page").
	 * The operator's question: "Can prod take a deploy now, and if not, what stops it and when does that change? Which of its places are in
	 * trouble, wave by wave? What is queued at its door, and what holds each? How is it built?"
	 * The page is the /environments row of this env, enlarged (EnvsWhy with `only`: the same env tag, window line, place tiles and connectors,
	 * so a click from the row keeps your place), then what waits at its door (the index's waiting rows, WhyWaitingRows) and its setup as
	 * reference. No app lists of healthy apps, no per-deploy history (FILM-BAR 5c), no new shapes (5b), no coloured text (5a).
	 * Model: why-model.ts `whyEnvs` (the index's own), so the row and the page agree by construction.
	 */
	import { ArrowRightOutline, ClockOutline, CogOutline } from 'flowbite-svelte-icons';
	import PageHeader from '$lib/components/PageHeader.svelte';
	import Card from '$lib/components/Card.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import { envTheme } from '../rollout-view';
	import FailureBanner from '../FailureBanner.svelte';
	import EnvsWhy from './EnvsWhy.svelte';
	import { envView } from './pipeline';
	import WhyWaitingRows from './WhyWaitingRows.svelte';
	import { whyEnvs, PAGE_LOOK_CAP, type Rule } from './why-model';
	import type { HomeState, TierKey } from '../data';

	let { state: hs, tier }: { state: HomeState; tier: TierKey } = $props();
	const e = $derived(whyEnvs(hs, PAGE_LOOK_CAP).find((x) => x.tier === tier) ?? null);
	/* the lead failure here: the default page's banner, kept (it carries the page's one action, Roll back) */
	const V = $derived(envView(hs, tier));
	const KIND: Record<Rule['kind'], string> = { schedule: 'Window', approval: 'Approval', dependency: 'Dependency', promotion: 'Promotion', other: 'Rule' };
	const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
</script>

{#if e}
	<div class="w-full px-4 py-6 sm:px-6" data-page="env" data-opt="EnvWhy" data-truth-env={e.tier}>
		<div class="flex min-w-0 flex-col gap-6">
			<PageHeader title={e.title} class="-mb-1">
				{#snippet leading()}<Chip role="env" theme={envTheme(e!.tier)} label={e!.tier} wide />{/snippet}
				{#snippet actions()}<span class="t-meta tabular-nums text-fg-muted" data-env-counts>{plural(e!.total, 'app', 'apps')} · {plural(e!.setup.places, 'place', 'places')}</span>{/snippet}
			</PageHeader>

			{#if V?.banner}<div class="contents" data-truth-kind="banner" data-truth-app={V.banner.row.app}><FailureBanner b={V.banner} /></div>{/if}

			<div class="flex min-w-0 flex-col gap-4">
				<!-- THE CENTREPIECE: the index row of this env, enlarged -->
				<EnvsWhy state={hs} only={e.tier} />

				{#if e.prev}
					<Card icon={ClockOutline} title="Waiting" padded={false}>
						{#snippet rollup()}<span class="t-card-rollup tabular-nums text-fg-muted" data-waiting-rollup>{e!.waiting.length} waiting</span>{/snippet}
						<WhyWaitingRows env={e} count={false} />
					</Card>
				{/if}

				<Card icon={CogOutline} title="Setup" padded={false}>
					{#snippet rollup()}<span class="t-card-rollup tabular-nums text-fg-muted">{plural(e!.setup.rules.length, 'rule', 'rules')}</span>{/snippet}
					<div class="setup" data-setup>
						<!-- wave order: chips and arrows, each wave with its place count -->
						<div class="srow">
							<span class="t-label text-fg-subtle">Order</span>
							<span class="chain">
								{#if e.waves.length}
									{#each e.waves as w, i (w.wave)}{#if i}<ArrowRightOutline class="h-3 w-3 text-fg-subtle" aria-hidden="true" />{/if}<span class="pill t-ui-sm tabular-nums text-fg">Wave {w.wave}<span class="text-fg-muted">{plural(w.places.length, 'place', 'places')}</span></span>{/each}
								{:else}
									<span class="pill t-ui-sm tabular-nums text-fg">{plural(e.setup.places, 'place', 'places')}<span class="text-fg-muted">one wave</span></span>
								{/if}
							</span>
						</div>
						{#if e.setup.rules.length}
							<ul class="rules m-0 list-none p-0">
								{#each e.setup.rules as r (r.kind + r.name)}
									<li class="rule" data-rule={r.kind}>
										<span class="kind t-meta text-fg-subtle">{KIND[r.kind]}</span>
										<span class="t-ui text-fg">{r.name}</span>
										{#if r.holding}<span class="t-meta tabular-nums text-fg-muted ml-auto">holds {plural(r.holding, 'app', 'apps')}</span>{/if}
									</li>
								{/each}
							</ul>
						{:else}
							<p class="none t-ui-sm text-fg-muted">No rules: deploys enter any time</p>
						{/if}
					</div>
				</Card>
			</div>
		</div>
	</div>
{/if}

<style>
	.setup { display: flex; flex-direction: column; }
	.srow { display: flex; align-items: center; flex-wrap: wrap; gap: 8px 16px; min-height: 44px; padding: 8px 16px; }
	.chain { display: inline-flex; align-items: center; flex-wrap: wrap; gap: 8px; }
	/* the env-strip pill (the connector's "N waiting"): radius 6, a neutral hairline, surface fill */
	.pill { display: inline-flex; align-items: center; gap: 8px; height: 28px; padding: 0 8px; border: 1px solid var(--k-line); border-radius: 6px; background: var(--k-surface); white-space: nowrap; }
	.rules { border-top: 1px solid var(--k-line-subtle); }
	.rule { display: flex; align-items: center; gap: 12px; min-height: 44px; padding: 0 16px; }
	.rule + .rule { border-top: 1px solid var(--k-line-subtle); }
	.kind { width: 88px; flex: none; }
	.none { margin: 0; padding: 12px 16px; border-top: 1px solid var(--k-line-subtle); }
	@media (max-width: 639.98px) { .srow, .rule, .none { padding-left: 12px; padding-right: 12px; } .kind { width: 72px; } }
</style>
