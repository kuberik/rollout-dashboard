<svelte:options runes={true} />

<script lang="ts">
	import { TONE } from '$lib/view-models/state-tone';
	/**
	 * THE FLEET CARD (r39 kit parts/repocard.js `fleetCard`), a SECTION of Home beside Attention (ship-rails 2026-11-30: fluid columns, no rail). "Is anything wrong or moving elsewhere." It carries
	 * every row the rail's Fleet card did (failing, held, waiting, checking, deploying: mark · app · place chips …… state word) and the "Failing elsewhere" rows folded into it (a failing app keeps its failing check as a second line); Recent deploys live on /activity.
	 * Role: the fleet-context card. WHY NOTHING EXISTING FITS: HomeRail/FleetRow draw every app as a lane (a spreadsheet of cells beside an Attention
	 * band that already carries the asks); this card names only the trouble that is NOT the viewer's (failing / held rollouts), one row per app +
	 * state, then the last deploys, so the reader sees the fleet without a second copy of their own work. PROPORTIONS: the Card shell with its 47px
	 * header and the 40px quiet row of the list cards (Rollouts' At rest, Environments' Recent deploys). Marks are StatusMark (failed / held), a
	 * quiet 6px dot for a clean deploy, the tier chip family for the place. The whole row is one link (`.tap-zone` + `.tap-link`).
	 * The model is home-page.ts `fleet` (unit-tested); nothing is decided here.
	 */
	import { GridOutline, CheckOutline } from 'flowbite-svelte-icons';
	import Card from '$lib/components/Card.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import StatusMark from '$lib/components/StatusMark.svelte';
	import { envTheme } from '$lib/components/new/rollout-view';
	import type { FleetTrouble } from '$lib/components/new/home-page';

	let { trouble }: { trouble: FleetTrouble[] } = $props();
	const label = (tier: string, place: string) => (!place ? tier : /^(\d+ of )?\d+ regions?$/.test(place) ? place.replace(/ (regions?)$/, ` ${tier} $1`) : `${tier}-${place}`);
</script>

<Card icon={GridOutline} title="Fleet" padded={false} class="fleet-card">
	{#snippet rollup()}<a href="/apps" class="t-meta relative z-[1] text-fg-subtle hover:text-fg hover:underline">all apps</a>{/snippet}
	<div data-fleet>
		{#if !trouble.some((t) => t.mark !== 'deploying' && t.mark !== 'checking')}
			<p class="t-body m-0 flex min-h-10 items-center gap-2 px-4 text-fg-muted" data-fleet-calm><span class="inline-grid h-4 w-4 shrink-0 place-items-center"><CheckOutline class="h-4 w-4 text-success" aria-hidden="true" /></span>All healthy elsewhere</p>
		{/if}
		{#if trouble.length}
			<ul class="m-0 list-none p-0" data-fleet-trouble>
				{#each trouble as t (t.key)}
					<li class="fl tap-zone relative flex min-h-10 min-w-0 items-center gap-2 px-4 py-1 hover:bg-hover" data-fleet-row="trouble" data-truth-app={t.app}>
						<span class="inline-grid h-4 w-4 shrink-0 place-items-center">{#if t.mark === 'held'}<!-- the /rollouts held mark (held ink on the held tint), for Held and Paused alike: not a second, neutral pause --><StatusMark state="held" label={t.word} />{:else}<StatusMark state={t.mark} tone="neutral" recovered={t.mark === 'failed' && t.recovered} />{/if}</span>
						<div class="flex min-w-0 flex-1 flex-wrap items-center gap-x-2">
							<a href={t.href} class="tap-link t-body min-w-0 max-w-full shrink-0 truncate text-fg">{t.app}</a>
							<span class="flex shrink-0 items-center gap-1">{#each t.places as p, pi (p.tier + p.place + '#' + pi)}<Chip role="env" theme={envTheme(p.tier)} label={label(p.tier, p.place)} wide />{/each}</span>
							<span class="t-meta ml-auto shrink-0 tabular-nums {t.mark === 'failed' && !t.recovered ? TONE.failed.ink : 'text-fg-muted'}" data-fleet-word>{t.word}</span>
							{#if t.reason}<span class="t-meta basis-full text-fg-muted [overflow-wrap:anywhere]" data-fleet-reason>{t.reason}</span>{/if}
						</div>
					</li>
				{/each}
			</ul>
		{/if}
	</div>
</Card>
