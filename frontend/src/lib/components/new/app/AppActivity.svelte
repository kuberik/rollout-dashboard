<script lang="ts">
	/**
	 * THE "RECENT ACTIVITY" CARD OF /apps/<name> (detail pass, owner decision 6, 2026-11-08: "use the Activity feed row style").
	 * ROLE: what happened to this app lately, one event per row. REFERENCE: /activity's FeedRow (the one row: status mark · sentence ·
	 * person · time · hairline between rows), here with `bare` because the page IS the app (no app glyph/name column, the verb leads:
	 * "Promoted PROD a -> b"); the time is the clock time under a day label exactly as /activity prints it. Day label = the card's 32px
	 * sub-header (Changes'), the footer says what is shown. NEW BY DESIGN: only the composition; every part is the product's.
	 */
	import { placeKeyOf } from '$lib/view-models/sites-waves';
	import Card from '$lib/components/Card.svelte';
	import { ClockOutline, ChevronRightOutline } from 'flowbite-svelte-icons';
	import FeedRow from '$lib/components/activity/FeedRow.svelte';
	import { activityVerb, bareVerb } from '$lib/view-models/activity-verb';
	import { formatClockTime } from '$lib/display-time';
	import { activityKindOf } from '$lib/view-models/activity-kind';
	import { bakePaused } from '$lib/bake-hold';
	import type { ActivityKind } from '$lib/view-models/activity-verb';
	import { getEnvironmentRank } from '$lib/env-order';
	import { actorFrom, type Actor } from '$lib/actor';
	import { actorSrc } from '$lib/components/new/data';
	import { getDisplayVersion } from '$lib/utils';
	import { deployActs } from '$lib/history-marks';
	import { historyEntrySince } from '$lib/view-models/event-age';
	import { getRolloutEnvironmentTheme, shortEnvLabel } from '$lib/environment-theme';
	import { startOfDayMs } from '$lib/display-time';
	import { displayTimeZone } from '$lib/timezone.svelte';
	import { now } from '$lib/stores/time';
	import { formatTimeAgoCompact } from '$lib/utils';
	import { href } from '$lib/paths';
	import { avatarSrc } from '../data';
	import { fanIn } from './activity-fan';
	import type { Rollout, Environment } from '../../../../types';

	let { rollouts, environments = [], limit = 6, recoveredOf = undefined, film = false, allHref = href('/activity') }: { /** ?opt=film r5b (FILM-BAR §5c): the footer's link to the whole feed, scoped to this app (/activity?app=<rollout>) */ allHref?: string; /** ?opt=film (app-page-film): one list of at most `limit` one-line rows, no filled day band (FILM-BAR §4: only the banner and the failing row get a fill), one-word verbs, the age in the time track */ film?: boolean; rollouts: Rollout[]; environments?: Environment[]; limit?: number; /** the place's failure is current and its checks are all OK again: the newest failure event takes the recovered ring (history stays resolved) */ recoveredOf?: (r: Rollout) => boolean } = $props();

	type Entry = { key: string; ts: string; kind: ActivityKind; current: boolean; recovered: boolean; env: string; theme: ReturnType<typeof getRolloutEnvironmentTheme>; from: string | null; to: string; actor: Actor; /** places this row stands for (a release's fan-out collapsed, see fanIn) */ n: number };
	/* a day is the display zone's day: `startOfDayMs` (display-time.ts) is the one bucket rule */
	const dayKey = (ts: string) => String(startOfDayMs(new Date(ts)));
	const all = $derived.by<Entry[]>(() => {
		const out: Entry[] = [];
		const ranks = new Map<string, number>();
		for (const e of environments) { const n = e.spec?.rolloutRef?.name; if (n && e.spec?.environment) ranks.set(n, Math.min(ranks.get(n) ?? Infinity, getEnvironmentRank(e.spec.environment))); }
		for (const [ri, r] of rollouts.entries()) {
			const history = r.status?.history ?? [];
			const env = environments.find((e) => e.metadata?.namespace === r.metadata?.namespace && e.spec?.rolloutRef?.name === r.metadata?.name);
			const envName = env ? placeKeyOf(env, environments) : '';
			const theme = env ? getRolloutEnvironmentTheme(r, env) : getRolloutEnvironmentTheme(r);
			const acts = deployActs(r);
			for (let i = 0; i < history.length; i++) {
				const h = history[i];
				if (!h.timestamp) continue;
				const ver = getDisplayVersion(h.version);
				let prev: string | null = null;
				for (let j = i + 1; j < history.length; j++) { const v = getDisplayVersion(history[j].version); if (v && v !== ver) { prev = v; break; } }
				const bs = h.bakeStatus || 'None';
				const actor = actorFrom(h.triggeredBy, actorSrc(h.triggeredBy?.name));
				const rank = getEnvironmentRank(envName);
				const kind = activityKindOf({ bakeStatus: bs, bakeStatusMessage: h.bakeStatusMessage, failedHealthChecks: !!h.failedHealthChecks?.length, bakePaused: bakePaused(h), isRollback: acts[i]?.kind === 'rollback', actorKind: actor.kind, envRank: rank, firstEnvRank: Math.min(ranks.get(r.metadata?.name ?? '') ?? Infinity, rank) });
				const ts = bs === 'Failed' ? historyEntrySince(h) ?? h.timestamp : h.timestamp;
				out.push({ key: `${ri}:${i}`, ts, kind, current: i === 0, recovered: i === 0 && (kind === 'failed' || kind === 'failedHealthCheck') && !!recoveredOf?.(r), env: shortEnvLabel(theme) || envName, theme, from: prev, to: ver, actor, n: 1 });
			}
		}
		return fanIn(out.sort((a, b) => new Date(b.ts).getTime() - new Date(a.ts).getTime()));
	});
	/* ?opt=film r5b (AD B1, reverses AD r1's "events only"): the newest events INCLUDE the in-flight and failed deploys. Leaving them out made
	   the list contradict the ledger (staging Failing on 3.27.0 while its newest activity row said 3.25.0 -> 3.26.0) and dropped the failure's
	   age, which this row now carries once. Each row keeps its state's own mark (FeedRow tone), as the default page draws it. */
	const totals = $derived.by(() => { const m = new Map<string, number>(); for (const e of all) { const k = dayKey(e.ts); m.set(k, (m.get(k) ?? 0) + 1); } return m; });
	const failed = $derived(all.filter((e) => (e.kind === 'failed' || e.kind === 'failedHealthCheck') && dayKey(e.ts) === dayKey(all[0]?.ts ?? '')).length);
	const label = (ts: string) => { const d = Math.round((startOfDayMs($now) - startOfDayMs(new Date(ts))) / 86_400_000); return d === 0 ? 'Today' : d === 1 ? 'Yesterday' : new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: displayTimeZone() }); };
	const groups = $derived.by(() => {
		const m = new Map<string, { label: string; key: string; rows: Entry[] }>();
		for (const e of all.slice(0, limit)) {
			const k = dayKey(e.ts);
			const g = m.get(k) ?? { label: label(e.ts), key: k, rows: [] };
			g.rows.push(e); m.set(k, g);
		}
		return [...m.values()];
	});
	const shown = $derived(groups.reduce((n, g) => n + g.rows.length, 0));
	/** "6 of 35 today" when every shown event is one day's, else "6 of 41" */
	const footLeft = $derived(groups.length === 1 ? `${shown} of ${totals.get(groups[0].key) ?? shown} ${groups[0].label.toLowerCase()}` : `${shown} of ${all.length}`);
</script>

<Card icon={ClockOutline} title="Recent activity" padded={false} smooth={false}>
	<!-- apps-9 AQ9: "failed" is said once per page (How it's going' Failed row); the activity header carries no count -->
	{#snippet rollup()}{/snippet}
	{#if all.length === 0}
		<div class="flex flex-col items-center gap-1 px-4 py-6 text-center">
			<ClockOutline class="h-5 w-5 text-fg-disabled" aria-hidden="true" />
			<p class="t-ui text-fg">No activity yet</p>
			<p class="t-meta text-fg-subtle">Deploys and promotions of this app appear here.</p>
		</div>
	{:else}
		{#if film}
			<ul class="lc-rows" data-activity-film>
				{#each all.slice(0, limit) as e (e.key)}
					{@const vb = activityVerb(e.kind)}
					<FeedRow bare app="" href="" verb={e.kind === 'failedHealthCheck' ? 'Failed' : bareVerb(e.kind)} tone={vb.tone} live={e.current} markRecovered={e.recovered} chip={e.env ? (e.n > 1 ? `${e.n} ${e.env === 'production' ? 'prod' : e.env} regions` : e.env === 'production' ? 'prod' : e.env) : null} theme={e.theme}
						from={e.from} to={e.to} actor={e.actor.kind === 'person' ? { ...e.actor, src: avatarSrc(e.actor.name) } : null} age={formatTimeAgoCompact(e.ts, $now)} />
				{/each}
			</ul>
		{:else}
		{#each groups as g (g.key)}
			<div class="ac-day t-label flex h-8 items-center border-b border-line-subtle bg-subtle px-4 text-fg-muted">{g.label}</div>
			<ul class="lc-rows">
				{#each g.rows as e (e.key)}
					{@const vb = activityVerb(e.kind)}
					<FeedRow bare app="" href="" verb={bareVerb(e.kind)} tone={vb.tone} live={e.current} markRecovered={e.recovered} chip={e.env ? (e.n > 1 ? `${e.n} ${e.env === 'production' ? 'prod' : e.env} regions` : e.env === 'production' ? 'prod' : e.env) : null} theme={e.theme}
						from={e.from} to={e.to} actor={e.actor.kind === 'person' ? { ...e.actor, src: avatarSrc(e.actor.name) } : null} age={formatClockTime(e.ts)} />
				{/each}
			</ul>
		{/each}
		{/if}
		<div class="flex h-11 items-center justify-between gap-3 border-t border-line px-4">
			{#if film}<span></span>{:else}<span class="t-meta tabular-nums text-fg-muted">{footLeft}</span>{/if}
			{#if film}
				<!-- ?opt=film r5b (FILM-BAR §5c): the card is capped at `limit` rows whatever the volume; the rest is one link away, drawn as the page's other nav links (All environments) -->
				<a href={allHref} class="nav-link t-ui-sm !py-0 max-sm:min-h-11" data-activity-all>All activity<ChevronRightOutline class="h-3 w-3" aria-hidden="true" /></a>
			{:else}
			<a href={href('/activity')} class="t-ui-sm inline-flex items-center gap-1 text-fg hover:underline max-sm:min-h-11">All activity <span aria-hidden="true">→</span></a>
			{/if}
		</div>
	{/if}
</Card>

<style>
	/* ?opt=film r5b (FILM-BAR §5a, no coloured text): with live and failed events back in the list, the verb stays neutral ink; only the
	   mark carries the state (FeedRow's verbInk tints it on other pages) */
	[data-activity-film] :global(.fr-v) { color: var(--k-fg); }
	/* ?opt=film r5c phone AD B1: one row grammar at every width (the card is under 600px wide at 1440 too). Every row is the same 52px: the
	   event (verb · env tag) over its meta (from -> to · person), title over meta like every change row (exp/identity). The rows are not
	   links, so FeedRow's 32px chevron slot goes and the age ends on the card's text edge (card edge - 16), with the state words and the
	   rollup. Nothing wraps to a third line at 360: each line truncates instead. */
	[data-activity-film] :global(.fr-bare .fr-in) { grid-template-columns: 16px minmax(0, 1fr) auto; column-gap: 12px; row-gap: 0; height: 52px; min-height: 52px; padding: 0; }
	[data-activity-film] :global(.fr-bare .fr-ch) { display: none; }
	[data-activity-film] :global(.fr-bare .fr-mk) { grid-column: 1; grid-row: 1; align-self: start; margin-top: 8px; height: 20px; display: grid; place-items: center; }
	[data-activity-film] :global(.fr-bare .fr-age) { grid-column: 3; grid-row: 1; align-self: start; margin-top: 8px; line-height: 20px; }
	[data-activity-film] :global(.fr-bare .fr-what) { grid-column: 2; grid-row: 1; display: flex; flex-wrap: wrap; align-items: center; align-content: center; column-gap: 8px; row-gap: 0; height: 52px; white-space: nowrap; overflow: hidden; }
	/* a zero-height full-width break: line 1 = verb · env tag, line 2 = from -> to · person */
	[data-activity-film] :global(.fr-bare .fr-what)::after { content: ''; order: 1; flex-basis: 100%; height: 0; }
	[data-activity-film] :global(.fr-bare .fr-v), [data-activity-film] :global(.fr-bare .fr-chip) { order: 0; height: 20px; display: inline-flex; align-items: center; }
	[data-activity-film] :global(.fr-bare .fr-ref) { order: 2; min-width: 0; line-height: 16px; height: 16px; flex: 0 1 auto; }
	[data-activity-film] :global(.fr-bare .fr-who-in) { order: 3; margin-left: 0; flex: 0 1 auto; min-width: 0; height: 16px; }
	[data-activity-film] :global(.fr-bare .fr-who) { display: none; }
</style>
