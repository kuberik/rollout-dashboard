<svelte:options runes={true} />

<script lang="ts">
	import { TONE } from '$lib/view-models/state-tone';
	/**
	 * THE FLEET CARD, cut to "Failing elsewhere" (ship-home 2026-11-30; was Home's rail card). Role: the last card of Home's one column — the
	 * fleet's failing apps that are NOT the viewer's (their own failures are Attention rows), one 40px row per app: mark · app · tier badge ……
	 * the failing check. The rollup is the count in the danger ink and the way to /rollouts. Held / moving rows live on /rollouts and the
	 * recent deploys on /activity: dropped here. Owner: rails are distraction; a fleet fact is not the page's headline, so this is a card, not
	 * a banner (one design review, 2026-11-30: a red banner above the ask outranked Approve). The model is home-page.ts `elsewhere` (unit-tested).
	 */
	import { GridOutline } from 'flowbite-svelte-icons';
	import Card from '$lib/components/Card.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import StatusMark from '$lib/components/StatusMark.svelte';
	import { envTheme } from '$lib/components/new/rollout-view';
	import type { FleetFailing } from '$lib/components/new/home-page';

	let { failing }: { failing: FleetFailing } = $props();
	const word = $derived(failing.live ? `${failing.live} failing` : `${failing.apps.length} failed`);
</script>

<Card icon={GridOutline} title="Failing elsewhere" padded={false} class="fleet-card">
	{#snippet rollup()}<span class="t-meta flex items-center gap-x-1.5 tabular-nums"><span class="font-medium {failing.live ? TONE.failed.ink : 'text-fg-muted'}" data-fleet-count>{word}</span><span class="text-fg-disabled" aria-hidden="true">·</span><a href="/rollouts" class="hit-32 relative z-[1] text-fg-subtle hover:text-fg hover:underline">All rollouts ›</a></span>{/snippet}
	<ul class="m-0 list-none divide-y divide-line-subtle p-0" data-fleet>
		{#each failing.apps as t (t.app)}
			<li class="fl tap-zone relative flex min-h-10 min-w-0 flex-wrap items-center gap-x-2 gap-y-1 px-4 py-2 hover:bg-hover max-sm:px-3" data-fleet-row="trouble" data-truth-app={t.app}>
				<span class="inline-grid h-4 w-4 shrink-0 place-items-center"><StatusMark state="failed" recovered={t.recovered} /></span>
				<a href={t.href} class="tap-link t-body shrink-0 font-medium text-fg">{t.app}</a>
				{#if t.tier}<Chip role="env" theme={envTheme(t.tier)} label={t.tier} />{/if}
				{#if t.reason}<span class="t-meta min-w-0 text-fg-muted [overflow-wrap:anywhere] sm:ml-auto max-sm:basis-full max-sm:pl-6" data-fleet-reason>{t.reason}</span>{/if}
			</li>
		{/each}
	</ul>
</Card>
