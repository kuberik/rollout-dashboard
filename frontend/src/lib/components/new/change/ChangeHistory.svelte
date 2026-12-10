<script lang="ts">
	/**
	 * THE CHANGE'S STORY (change-strip r2; owner 2026-11-12: "main thing 'history' cards is pretty bland"). An activity feed, NEWEST FIRST
	 * (owner, as the rollout History tab reads), the life read upwards:
	 * merged -> released -> deployed to each tier (prod: one event per WAVE, its sites named) -> checking / held / waiting / failed /
	 * rolled back. The environment strip in the header owns the at-a-glance progression; History tells the story with detail.
	 * ROW: [coloured mark] verb in its state ink · env chip (tier identity) · the sites of a wave / the app | age
	 *      line 2: build (mono) · who (avatar + login, "Automatic" is silent) · cause · the link (PR / CI run / rollout) | "+2h 10m" since the
	 *      event before it. One emphasis per tier: verb (t-ui), facts (t-meta muted), clocks (t-meta subtle tabular).
	 * MARKS: deployed = the tabs' success check (BakeStatusIcon Succeeded, green); in flight = StatusMark checking / deploying; held /
	 * waiting = StatusMark held / approval; failed = the one solid disc; merged / released / rolled back = the kind marks.
	 * REFERENCES: GitHub's PR timeline (event icon, actor, link), Linear's issue activity (one line, quiet clock), Vercel's deployment events
	 * (state colour on the mark only), the rollout History tab's spine (`ledgerSpine`) and its row rhythm (16px mark column, py-3).
	 * The row is a `.tap-zone`; its ONE `.tap-link` is the visible link on line 2 (no second control for the same destination).
	 */
	import { toneInk } from '$lib/view-models/state-tone';
	import { ClockOutline, ArrowUpRightFromSquareOutline, ChevronRightOutline } from 'flowbite-svelte-icons';
	import ChangeKindMark from './ChangeKindMark.svelte';
	import Card from '$lib/components/Card.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import StatusMark from '$lib/components/StatusMark.svelte';
	import BakeStatusIcon from '$lib/components/BakeStatusIcon.svelte';
	import Avatar from '$lib/components/Avatar.svelte';
	import AppGlyph from '$lib/components/AppGlyph.svelte';
	import { ledgerSpine } from '$lib/ledger-spine';
	import { actorSrc, avatarSrc, ago, failureRecoveredNow, personName } from '../data';
	import { href as toHref } from '$lib/paths';
	import { newestFailureEvents } from '$lib/view-models/failure-currency';
	import { envTheme } from '../rollout-view';
	import { isViewer, clock, span } from '../change-view';
	import { foldWindow, type Ev } from './detail-model';
	import { tierRank } from '$lib/view-models/sites-waves';

	let {
		events,
		multiApp = false,
		headBuild = null,
		ciHref = null,
		compact = false,
		headerWho = null,
		max = 6,
		moreHref = null,
		class: className = ''
	}: {
		events: Ev[];
		/** the header's build: an event prints its build id only when it differs */
		headBuild?: string | null;
		/** a change in several apps names the app on every row */
		multiApp?: boolean;
		/** the CI run of the change's build (the Released event links it) */
		ciHref?: string | null;
		/** ?opt=better: ONE 48px line per event (mark · verb · env · app · regions · who · age), no spine, no deltas, no second line; at most `max` rows, the rest ONE fold row to `moreHref` (never an in-place expand) */
		compact?: boolean;
		/** ?opt=better: the person the page header already names; a Merged row by them does not say it again (one fact once) */
		headerWho?: string | null;
		max?: number;
		moreHref?: string | null;
		class?: string;
	} = $props();
	const FOLD = 10;
	let open = $state(false);
	const gap = $derived(open ? null : foldWindow(events, FOLD));
	const shown = $derived(events.map((e, i) => ({ e, i })).filter((x) => !gap || x.i < gap[0] || x.i >= gap[1]));
	const hidden = $derived(gap ? gap[1] - gap[0] : 0);
	const verbInk = (e: Ev) => (e.kind === 'deployed' || e.kind === 'redeploy' ? 'text-fg' /* ship-feeds: one title ink for past events */ : e.kind === 'moving' ? toneInk(/checking/i.test(e.words) ? 'checking' : 'deploying') : toneInk(e.kind, 'text-fg'));
	/** newest first: the time since the event BELOW it (the one before it in time), on the clock the ages read ("+2h 10m"); none on the oldest */
	const delta = (i: number) => {
		const a = events[i + 1]?.at, b = events[i]?.at;
		if (!a || !b) return '';
		const ms = Date.parse(b) - Date.parse(a);
		return ms >= 60_000 ? '+' + (ms >= 86_400_000 ? Math.floor(ms / 86_400_000) + 'd' : span(ms)) : '';
	};
	const linkOf = (e: Ev): { text: string; href: string; ext: boolean } | null =>
		e.kind === 'merged' && e.href ? { text: e.words === 'Committed' ? 'Commit' : 'Pull request', href: e.href, ext: true }
		: e.kind === 'released' && ciHref ? { text: 'CI run', href: ciHref, ext: true }
		: e.href ? { text: 'Rollout', href: e.href, ext: false } : null;
	const sitesText = (e: Ev) => (e.tier === 'prod' && (e.wave != null || e.places.length > 1) ? e.places.map((p) => p.label).join(', ') : '');
	/** only a place's newest failure that is still its current state can be recovered; earlier failures are history */
	const newestFail = $derived(newestFailureEvents(events));
	const recoveredEv = (e: Ev) => !!e.href && newestFail.has(e) && failureRecoveredNow(e.href);
	const showWho = (e: Ev) => !!e.who && e.who !== 'Automatic';
	/* compact: a person is named only on Merged and Approved rows (a deploy's actor is the controller's) */
	/* a merge names the GitHub author; every other event names the cluster user who deployed or approved it */
	const whoSrc = (e: Ev) => (e.kind === 'merged' ? avatarSrc(e.who) : actorSrc(e.who));
	const compactWho = (e: Ev) => showWho(e) && (e.kind === 'merged' || /approv/i.test(e.words)) && !(e.kind === 'merged' && !!headerWho && e.who === headerWho);
	/* compact: a place event draws its env as the chip, so the verb drops the words that say it again ("Held in staging" + STAGING = "Held" + STAGING, as "Deployed" + DEV) */
	const TIERS = /\b(dev|test|staging|prod)\b/gi;
	const chipOf = (e: Ev) => (e.tier && e.kind !== 'merged' && e.kind !== 'released' && (!/\sin\s/i.test(e.words) || new RegExp(`\\sin\\s+${e.tier}$`, 'i').test(e.words)) ? e.tier : null);
	/* r2 (4): a hold across several tiers ("Held in prod and staging") draws one env chip per tier, in the strip's order, and the verb drops the words the chips say */
	const chipsOf = (e: Ev): NonNullable<Ev['tier']>[] => {
		const one = chipOf(e);
		if (one) return [one];
		if (e.kind === 'merged' || e.kind === 'released') return [];
		const m = /\sin\s+((?:(?:dev|test|staging|prod)(?:,|\s|and)*)+)$/i.exec(e.words);
		if (!m) return [];
		const ts = [...new Set([...m[1].matchAll(TIERS)].map((x) => x[1].toLowerCase()))] as NonNullable<Ev['tier']>[];
		return ts.sort((a, b) => tierRank(a, 0) - tierRank(b, 0));
	};
	/* r2 (7): "Wave N" is ONE wording on every row: the verb is the bare word, the wave is its own meta fact */
	const verbOf = (e: Ev) => {
		const w = chipsOf(e).length ? e.words.replace(/\s+in\s+.*$/i, '') : e.words;
		return w.replace(/^Wave \d+\s+/i, '').replace(/^./, (x) => x.toUpperCase());
	};
	/** a deploy of a NEWER build that carries the change (reach.ts: the exact build was skipped here): the row says which build, quietly; the header's own build is never repeated */
	const carriedBy = (e: Ev) => !!e.build && e.build !== headBuild && (e.kind === 'deployed' || e.kind === 'redeploy' || e.kind === 'moving');
	const waveOf = (e: Ev) => (e.wave != null ? `Wave ${e.wave}` : /^Wave \d+/i.test(e.words) ? /^Wave \d+/i.exec(e.words)![0] : '');
	const lineEvents = $derived(compact ? events.slice(0, max) : []);
	const earlier = $derived(compact ? Math.max(0, events.length - max) : 0);
	const spine = (node: HTMLElement) => (compact ? undefined : ledgerSpine(node));
</script>

<Card class={className} icon={ClockOutline} title="History" verdict="{events.length} events" padded={false}>
	{#if compact}
	<ul class="divide-y divide-line-subtle" data-change-history data-history-compact>
		{#each lineEvents as e (e.key)}
			{@const ln = linkOf(e)}
			{@const sites = sitesText(e)}
			<li data-ev={e.kind} data-place={e.place ?? undefined}>
				<div class="tap-zone flex min-h-[48px] items-center gap-3 px-4 max-sm:py-2 hover:bg-hover" data-ev-line>
					<span class="flex h-5 w-4 shrink-0 items-center justify-center">
						{#if e.kind === 'released'}<ChangeKindMark kind="build" label="Released" />
						{:else if e.kind === 'merged'}<ChangeKindMark kind={e.words === 'Committed' ? 'commit' : 'merge'} label={e.words} />
						{:else if e.kind === 'rollback'}<ChangeKindMark kind="rollback" label="Rolled back" />
						{:else if e.kind === 'deployed' || e.kind === 'redeploy'}<BakeStatusIcon bakeStatus="Succeeded" size="small" />
						{:else if e.kind === 'moving'}<StatusMark state={/checking/i.test(e.words) ? 'checking' : 'deploying'} />
						{:else if e.kind === 'waiting'}<StatusMark state="approval" tone="held" />
						{:else if e.kind === 'held'}<StatusMark state="held" />
						{:else}<StatusMark state="failed" recovered={recoveredEv(e)} />{/if}
					</span>
					{#if ln}<a href={ln.ext ? ln.href : toHref(ln.href)} target={ln.ext ? '_blank' : undefined} rel={ln.ext ? 'noopener noreferrer' : undefined} class="tap-link t-ui shrink-0 whitespace-nowrap {recoveredEv(e) ? 'text-fg-muted' : verbInk(e)}" title={ln.ext ? `Open ${ln.text.toLowerCase()} ↗` : 'Open rollout'} data-ev-verb data-ev-link>{verbOf(e)}</a>{:else}<span class="t-ui shrink-0 whitespace-nowrap {recoveredEv(e) ? 'text-fg-muted' : verbInk(e)}" data-ev-verb>{verbOf(e)}</span>{/if}
					{#each chipsOf(e) as tier (tier)}<Chip role="env" theme={envTheme(tier)} label={tier} class="shrink-0" />{/each}
					{#if carriedBy(e)}<span class="t-meta shrink-0 whitespace-nowrap text-fg-muted" data-ev-build>in <span class="t-code-sm">{e.build}</span></span>{/if}
					{#if multiApp && e.app}<span class="t-meta inline-flex min-w-0 shrink items-center gap-1 text-fg-muted" data-ev-app><AppGlyph name={e.app} size={20} class="shrink-0" /><span class="min-w-0 [overflow-wrap:anywhere] sm:truncate">{e.app}</span></span>{/if}
					{#if waveOf(e)}<span class="t-meta shrink-0 whitespace-nowrap text-fg-muted" data-ev-wave>{waveOf(e)}</span>{/if}
					{#if sites}<span class="t-meta min-w-0 truncate text-fg-muted max-sm:hidden" data-ev-sites>{sites}</span>{/if}
					{#if compactWho(e)}<span class="t-meta inline-flex min-w-0 items-center gap-1.5 text-fg-muted max-sm:hidden" data-ev-who>{#if !isViewer(e.who)}<Avatar name={e.who ?? ''} src={whoSrc(e)} size={16} />{/if}<span class="truncate">{isViewer(e.who) ? 'you' : e.who}</span></span>{/if}
					<span class="t-meta ml-auto shrink-0 whitespace-nowrap tabular-nums text-fg-subtle" title={clock(e.at)} data-ev-age>{ago(e.at)}</span>
					<!-- the row's link cue AT REST (review 2026-12-04: a hover-only affordance is invisible on touch): a chevron opens the rollout, the square arrow leaves for GitHub / CI; a row with no link keeps the 12px track so every age ends at one x -->
					<span class="flex w-3 shrink-0 items-center justify-center text-fg-subtle" aria-hidden="true" data-ev-cue={ln ? (ln.ext ? 'ext' : 'in') : undefined}>{#if ln}{#if ln.ext}<ArrowUpRightFromSquareOutline class="h-3 w-3" />{:else}<ChevronRightOutline class="h-3 w-3" />{/if}{/if}</span>
				</div>
			</li>
		{/each}
		{#if earlier > 0 && moreHref}<li><a href={toHref(moreHref)} class="nav-link t-ui-sm flex min-h-[48px] items-center px-4" data-history-more>{earlier} earlier {earlier === 1 ? 'event' : 'events'}<ChevronRightOutline class="ml-1 h-3 w-3" aria-hidden="true" /></a></li>{/if}
	</ul>
	{:else}
	<ul class="cdh divide-y divide-line-subtle" data-change-history use:spine>
		{#each shown as { e, i } (e.key)}
			{#if gap && i === gap[1]}
				<li class="cdh-fold py-2 pl-[44px] pr-4"><button type="button" class="btn btn-secondary btn-xs relative z-[2] max-sm:min-h-11" aria-expanded={open} onclick={() => (open = true)}>Show {hidden} more</button></li>
			{/if}
			{@const ln = linkOf(e)}
			{@const sites = sitesText(e)}
			{@const dt = delta(i)}
			<li data-ev={e.kind} data-place={e.place ?? undefined}>
				<div class="cdh-row tap-zone min-h-14 px-4 py-3 hover:bg-hover">
					<span class="cdh-mark flex h-5 shrink-0 items-center justify-center" data-spine-mark>
						{#if e.kind === 'released'}<ChangeKindMark kind="build" label="Released" />
						{:else if e.kind === 'merged'}<ChangeKindMark kind={e.words === 'Committed' ? 'commit' : 'merge'} label={e.words} />
						{:else if e.kind === 'rollback'}<ChangeKindMark kind="rollback" label="Rolled back" />
						{:else if e.kind === 'deployed' || e.kind === 'redeploy'}<BakeStatusIcon bakeStatus="Succeeded" size="small" />
						{:else if e.kind === 'moving'}<StatusMark state={/checking/i.test(e.words) ? 'checking' : 'deploying'} />
						{:else if e.kind === 'waiting'}<StatusMark state="approval" tone="held" />
						{:else if e.kind === 'held'}<StatusMark state="held" />
						{:else}<StatusMark state="failed" recovered={recoveredEv(e)} />{/if}
					</span>
					<span class="cdh-l1 flex min-h-5 min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
						<span class="t-ui whitespace-nowrap {recoveredEv(e) ? 'text-fg-muted' : verbInk(e)}" data-ev-verb>{e.words}</span>
						{#if e.tier && (e.kind === 'deployed' || e.kind === 'moving' || e.kind === 'redeploy')}<Chip role="env" theme={envTheme(e.tier)} label={e.tier} />{/if}
						{#if sites}<span class="t-meta min-w-0 [overflow-wrap:anywhere] text-fg-muted" data-ev-sites>{sites}</span>{/if}
						{#if multiApp && e.app}<span class="t-meta inline-flex shrink-0 items-center gap-1 text-fg-muted" data-ev-app><AppGlyph name={e.app} size={20} class="shrink-0" />{e.app}</span>{/if}
					</span>
					<span class="cdh-age t-meta flex h-5 items-center justify-end whitespace-nowrap tabular-nums text-fg-subtle" title={clock(e.at)} data-ev-age>{ago(e.at)}</span>
					<span class="cdh-l2 t-meta flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-fg-muted">
						{#if e.build && e.build !== headBuild /* ship-feeds: the header names the build once; a row prints it only when it DIFFERS (a rollback, an older build) */}<span class="t-code-sm whitespace-nowrap text-fg-muted" data-ev-build>{e.build}</span>{/if}
						{#if showWho(e)}<span class="inline-flex min-w-0 items-center gap-1.5" data-ev-who>{#if !isViewer(e.who)}<Avatar name={personName(e.who) ?? e.who ?? ''} src={whoSrc(e)} size={16} />{/if}<span class="[overflow-wrap:anywhere]">{isViewer(e.who) ? 'you' : (personName(e.who) ?? e.who)}</span></span>{/if}
						{#if e.cause || e.from}<span class="min-w-0 [overflow-wrap:anywhere]" data-ev-cause title={[e.from ? `from ${e.from}` : '', e.cause ?? ''].filter(Boolean).join(' · ')}>{[e.from ? `from ${e.from}` : '', e.cause ?? ''].filter(Boolean).join(' · ')}</span>{/if}
						{#if ln}<a href={ln.href} target={ln.ext ? '_blank' : undefined} rel={ln.ext ? 'noopener noreferrer' : undefined} class="tap-link inline-flex items-center gap-1 whitespace-nowrap text-fg-subtle hover:text-fg" data-ev-link>{ln.text}{#if ln.ext}<ArrowUpRightFromSquareOutline class="h-3 w-3" aria-hidden="true" />{:else}<ChevronRightOutline class="h-3 w-3" aria-hidden="true" />{/if}</a>{/if}
					</span>
					<span class="cdh-dt t-meta whitespace-nowrap tabular-nums text-fg-subtle" data-ev-delta>{dt}</span>
				</div>
			</li>
		{/each}
		{#if open && events.length > FOLD}<li class="py-2 pl-[44px] pr-4"><button type="button" class="btn btn-secondary btn-xs relative z-[2] max-sm:min-h-11" aria-expanded={open} onclick={() => (open = false)}>Show fewer</button></li>{/if}
	</ul>
	{/if}
</Card>

<style>
	.cdh { position: relative; isolation: isolate; }
	.cdh::before { content: ''; position: absolute; left: var(--spine-x, 24px); top: var(--spine-top, 0); height: var(--spine-h, 0); width: 1px; background: var(--k-line-strong); z-index: 1; pointer-events: none; }
	.cdh-row { display: grid; grid-template-columns: 16px minmax(0, 1fr) auto; column-gap: 12px; row-gap: 4px; align-items: start; }
	.cdh-mark { grid-row: 1; grid-column: 1; position: relative; z-index: 2; width: 16px; background: var(--k-surface); border-radius: 9999px; box-shadow: 0 0 0 3px var(--k-surface); }
	.cdh-l1 { grid-row: 1; grid-column: 2; }
	.cdh-age { grid-row: 1; grid-column: 3; }
	.cdh-l2 { grid-row: 2; grid-column: 2; }
	.cdh-l2:empty { display: none; }
	.cdh-dt { grid-row: 2; grid-column: 3; justify-self: end; line-height: 16px; }
</style>
