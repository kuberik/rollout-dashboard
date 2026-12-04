<svelte:options runes={true} />

<script lang="ts">
	/**
	 * /rollouts' side column, "Recent deploys" (exp/rollouts-improve r2, 2026-12-04). Role: what LANDED, beside the list of what is moving. It replaces
	 * the ActivityRail feed there (three lines per entry, verb clauses, and the same failing / deploying rollouts the list already rows; craft r1 #2,
	 * truth r1 #9). One line per place: [rollback mark] · app · env chip · build · age, newest first, the at-rest places only, so no entry is a row of
	 * the groups above. ActivityRail stays the feed of /activity and the other pages. Reference: the film's build rows (one line, mono build, quiet age),
	 * Railway's deployments list (service · env · when).
	 */
	import { ClockOutline } from 'flowbite-svelte-icons';
	import Card from '$lib/components/Card.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import WaveMark from '$lib/components/WaveMark.svelte';
	import { waveMark } from '$lib/view-models/wave-mark';
	import { envTheme } from '../rollout-view';
	import { recentLanded } from './change-rows';
	import type { RestRow } from '../rollouts-page';

	let { rest }: { rest: RestRow[] } = $props();
	const L = $derived(recentLanded(rest));
	const chipOf = (tier: string, place: string) => { const at = place.indexOf(' · '); return at > 0 ? `${tier}-${place.slice(at + 3)}` : tier; };
</script>

<Card icon={ClockOutline} title="Recent deploys" padded={false}>
	{#snippet rollup()}{#if L.today}<span class="t-meta tabular-nums text-fg-subtle" data-rail-today>{L.today} landed in 24h</span>{/if}{/snippet}
	{#if L.rows.length}
		<ul class="rl" data-recent-landed>
			{#each L.rows as r (r.key)}
				<li class="rl-r">
					<span class="rl-mk">{#if r.rolledBack}<WaveMark mark={waveMark([{ state: 'rolledBack' }], 'Rolled back')} />{/if}</span>
					<a class="rl-app" href={r.href} aria-label="{r.app} {r.place} {r.rolledBack ? 'rolled back to' : 'deployed'} {r.code}, {r.age} ago">{r.app}</a>
					<span class="rl-env"><Chip role="env" theme={envTheme(r.tier)} label={chipOf(r.tier, r.place)} wide /></span>
					<span class="rl-code t-code-sm">{r.code}</span>
					<span class="rl-age t-meta">{r.age}</span>
				</li>
			{/each}
		</ul>
	{:else}
		<p class="rl-empty t-meta">Nothing landed yet</p>
	{/if}
	<div class="rl-ft"><a href="/activity" class="btn btn-secondary btn-sm" data-rail-all-activity>All activity</a></div>
</Card>

<style>
	.rl { list-style: none; margin: 0; padding: 4px 16px; display: grid; grid-template-columns: 16px minmax(0, max-content) max-content minmax(0, 1fr) max-content; column-gap: 12px; }
	.rl-r { display: grid; grid-column: 1 / -1; grid-template-columns: subgrid; align-items: center; min-height: 40px; }
	.rl-r + .rl-r { border-top: 1px solid var(--k-line-subtle); }
	.rl-mk { display: grid; place-items: center; width: 16px; }
	.rl-app { font-size: 14px; line-height: 20px; font-weight: 500; color: var(--k-fg); min-width: 0; overflow-wrap: anywhere; border-radius: 4px; }
	.rl-app:hover { text-decoration: underline; text-underline-offset: 2px; }
	.rl-app:focus-visible { outline: 2px solid var(--k-focus); outline-offset: 2px; }
	.rl-env { display: inline-flex; white-space: nowrap; }
	.rl-code { color: var(--k-fg-muted); white-space: nowrap; }
	.rl-age { color: var(--k-fg-subtle); text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
	.rl-empty { margin: 0; padding: 16px; color: var(--k-fg-subtle); }
	.rl-ft { display: flex; padding: 12px 16px 16px; border-top: 1px solid var(--k-line-subtle); }
</style>
