<svelte:options runes={true} />

<script lang="ts">
	/**
	 * R6 PREVIEW (rollouts-alt r6, v2 after Luka 13:21 "preview could be better ... you're copying linear"). Role: ONE rollout at a glance,
	 * drawn as the film's rollout overview at card scale, not a property list. Built only from the film's own pieces:
	 *   title row   AppIdentity (identity convention) . env tag + region                                     mark + state word (12/500)
	 *   hero        the app's film env strip (PromotionLane `film`: every env of the app as a pill with its marks, THIS place raised,
	 *               its sites as marks in wave order = the live wave / site progress)
	 *   statement   when it is not at rest: the banner's grammar at card scale, a 14/600 headline + ONE chips line (the cause), the one
	 *               action at the right (Roll back / Retry). Held is the film banner's muted amber; failing stays neutral, red only on the mark.
	 *   change      the change it carries, ChangeIdentity inline (title . #PR . author), the version mono at the right
	 *   deploys     the last 3 deploys as the film's 32px place rows (mark . version mono . word . age): constant size at 10 or 1,000
	 *   footer      Open rollout ›
	 * Why new: no card shows ONE rollout beside a list. Lineage: "film overview at card scale" (r6 v2), a name not used before in this lane.
	 */
	import { EyeOutline, UndoOutline, PlaySolid, ChevronRightOutline, CheckOutline } from 'flowbite-svelte-icons';
	import { approveAct } from '../approvals.svelte';
	import Card from '$lib/components/Card.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import StatusMark from '$lib/components/StatusMark.svelte';
	import FilmMark from '$lib/components/home/film/FilmMark.svelte';
	import PromotionLane from '$lib/components/PromotionLane.svelte';
	import AppIdentity from '../identity/AppIdentity.svelte';
	import ChangeIdentity from '../identity/ChangeIdentity.svelte';
	import { changeRef } from '../identity/identity';
	import { laneOf } from '../Footprint.svelte';
	import { apps, rawAt, failureRecovered, approvalTarget, type HomeState } from '../data';
	import { envTheme } from '../rollout-view';
	import { getDisplayVersion, formatTimeAgoCompact } from '$lib/utils';
	import { now } from '$lib/stores/time';
	import type { DirItem } from './dir-model';
	import { stateWord, causeOf } from './r6-model';
	import type { Rollout } from '../../../../types';

	let { item, hs }: { item: DirItem; hs: HomeState } = $props();
	const act = $derived(item.act);
	/* M1: ONE word per object = the list row's word (stateWord), never wordText's full clause */
	const word = $derived(stateWord(item));

	/* the hero: the app page's own strip, the film look, this rollout's box raised */
	const A = $derived(apps(hs));
	const appItem = $derived(A.items.find((a) => a.app === item.name) ?? null);
	const lane = $derived(appItem ? laneOf(appItem, A.R.c.m as never, A.R.c.events as never).lane : null);
	const hrefFor = (n: { card: unknown }) => (n.card as { href?: string }).href ?? '';
	/* N1: the lane's `current` matches a node by its card ns + name; a regional place's card.ns is its own label, so take both from the node
	   whose href is THIS rollout's (the tier holding the selected region is then the raised pill, as for a one-place tier) */
	const here = $derived(lane ? Object.values(lane.byTier).flat().find((n) => !!n && hrefFor(n) === item.href) ?? null : null);
	const current = $derived(here ? { ns: here.card.ns, name: here.card.name } : { ns: item.tier, name: item.name });

	/* the last three deploys of THIS rollout, newest first (status.history) */
	type Dep = { key: string; version: string; mark: 'done' | 'failed' | 'deploying' | 'checking'; word: string; age: string };
	const MARK: Record<string, Dep['mark']> = { Succeeded: 'done', Failed: 'failed', Deploying: 'deploying', InProgress: 'checking', Baking: 'checking', BakeTimeRetrying: 'checking' };
	const WORD: Record<Dep['mark'], string> = { done: 'Healthy', failed: 'Failed', deploying: 'Deploying', checking: 'Checking' };
	const deps = $derived.by((): Dep[] => {
		const raw = rawAt(item.href) as unknown as Rollout | null;
		const h = raw?.status?.history ?? [];
		return h.slice(0, 3).map((e, i) => {
			const mark = MARK[e.bakeStatus ?? ''] ?? 'done';
			return { key: `${i}-${e.timestamp}`, version: getDisplayVersion(e.version as never), mark, word: e.bakeStatus === 'Cancelled' ? 'Cancelled' : WORD[mark], age: formatTimeAgoCompact(e.timestamp, $now) };
		});
	});
	/* the change a held / waiting row carries is the build WAITING here, not the one running: it gets its own row (AD r2 B2) */
	const waits = $derived(item.state === 'held' || item.state === 'waiting');
	type Build = { key: string; kind: 'waiting' | 'deploy'; mark: Dep['mark'] | 'held' | 'approval'; version: string; change: { title: string; ref: ReturnType<typeof changeRef>; person: string | null } | null; word: string; age: string };
	const chg = $derived(item.change ? { title: item.change.title, ref: item.change.ref ? changeRef({ ref: item.change.ref }) : null, person: item.change.person } : null);
	const builds = $derived.by((): Build[] => {
		const out: Build[] = [];
		if (waits && chg) out.push({ key: 'waiting', kind: 'waiting', mark: item.mark === 'approval' ? 'approval' : 'held', version: '', change: chg, word: '', age: '' });
		/* M1: the selected place's running build adds no second word while the place is failing / waiting / held (its row word is the one) */
		deps.forEach((d, i) => out.push({ key: d.key, kind: 'deploy', mark: d.mark, version: d.version, change: !waits && i === 0 && d.version === item.version ? chg : null, word: i === 0 && (waits || item.state === 'failing') ? '' : d.word, age: d.age }));
		return out;
	});
	const approve = $derived(item.state === 'waiting' && item.src.kind === 'active' && (item.src.row.row as { needsYou?: boolean }).needsYou ? approveAct(approvalTarget(item.src.row.row as never, hs)) : undefined);
	const tone = $derived(item.state === 'held' || item.state === 'waiting' ? 'held' : item.state === 'failing' ? 'bad' : 'calm');
	const statement = $derived(item.state !== 'rest' && item.state !== 'progress');
	/* one fact once: the strip's raised box already says "Failing", so a failing statement leads with its cause; a hold leads with its rule */
	const head = $derived(item.state === 'failing' && item.detail ? item.detail : word);
	const line = $derived(head === word ? causeOf(item) : '');

	/* D1 (no split disc): EnvRow draws a mixed wave as a two-colour pie (WaveMark, shared, not edited here). In THIS strip every wave is ONE
	   single-colour 6px dot: a mixed wave takes its most urgent kind's colour (CSS below, on WaveMark's data-kinds) and its <title> (added here
	   from the mark's own label, "Wave 1: 1 deployed, 1 checking") names the split. */
	let heroEl = $state<HTMLElement | null>(null);
	$effect(() => {
		const el = heroEl;
		if (!el) return;
		const fix = () => el.querySelectorAll<SVGElement>('svg.wm[data-kinds*=" "]').forEach((m) => {
			if (m.querySelector(':scope > title')) return;
			const t = document.createElementNS('http://www.w3.org/2000/svg', 'title');
			t.textContent = m.getAttribute('aria-label') ?? '';
			m.prepend(t);
		});
		fix();
		const mo = new MutationObserver(fix);
		mo.observe(el, { childList: true, subtree: true });
		return () => mo.disconnect();
	});
</script>

<Card icon={EyeOutline} title="Preview" padded={false}>
	{#snippet rollup()}<a class="nav-link t-ui-sm op" href={item.href} data-r6-open>Open rollout<ChevronRightOutline class="h-3 w-3" aria-hidden="true" /></a>{/snippet}
	<div class="pv" data-r6-preview data-key={item.key}>
		<div class="ti">
			<AppIdentity name={item.name} />
			<Chip role="env" theme={envTheme(item.tier)} label={item.tier} wide />
			{#if item.place}<span class="pl">{item.place}</span>{/if}
		</div>
		{#if lane}
			<div class="hero" data-r6-strip bind:this={heroEl}><PromotionLane {lane} film sites youAreHere {current} {hrefFor} recovered={(n) => failureRecovered(hrefFor(n))} /></div>
		{/if}
		{#if statement}
			<!-- the banner's grammar at card scale: headline + one chips line, the one action at the right -->
			<div class="sm sm-{tone}" data-r6-statement>
				<span class="mk"><StatusMark state={item.mark === 'done' || item.mark === 'rolledback' ? 'held' : item.mark} recovered={item.recovered} /></span>
				<div class="sb">
					<p class="sh">{head}</p>
					{#if line}<p class="sl">{line}</p>{/if}
				</div>
				{#if approve}
					<button type="button" class="btn btn-primary btn-sm" onclick={(e) => approve.onclick?.(e)} {...approve.data ?? {}}><CheckOutline class="h-4 w-4" aria-hidden="true" />Approve</button>
				{:else if act}
					{@const Icon = act.key === 'retry' ? PlaySolid : UndoOutline}
					{#if act.href}<a class="btn btn-secondary btn-sm" href={act.href} data-row-act={act.key}><Icon class="h-4 w-4" aria-hidden="true" />{act.label}</a>
					{:else}<button type="button" class="btn btn-secondary btn-sm" disabled title={act.title} data-row-act={act.key}><Icon class="h-4 w-4" aria-hidden="true" />{act.label}</button>{/if}
				{/if}
			</div>
		{/if}
	</div>
	{#if builds.length}
		<ul class="deps" data-r6-builds aria-label="Builds">
			{#each builds as d (d.key)}
				<li class="dep" data-build-kind={d.kind}>
					<span class="mk">{#if d.mark === 'done'}<FilmMark mark="done" />{:else}<StatusMark state={d.mark} />{/if}</span>
					{#if d.version}<span class="dv">{d.version}</span>{/if}
					<span class="dc" style="grid-column: {d.version ? 3 : 2} / {d.word ? 4 : d.age ? 5 : -1}">{#if d.change}<ChangeIdentity title={d.change.title} ref={d.change.ref} author={d.change.person} layout="stack" />{/if}</span>
					{#if d.word}<span class="dw">{d.word}</span>{/if}
					{#if d.age}<span class="da">{d.age}</span>{/if}
				</li>
			{/each}
		</ul>
	{/if}
</Card>

<style>
	.pv { display: flex; flex-direction: column; gap: 16px; padding: 16px; min-width: 0; }
	.ti { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; min-width: 0; }
	.ti :global(.aid-name) { font-weight: 600; }
	.pl { font-size: 13px; line-height: 20px; color: var(--k-fg-muted); }
	.mk { display: inline-grid; flex: none; }
	.hero { min-width: 0; overflow-x: auto; scrollbar-width: none; padding: 4px 0; }
	/* the film strip keeps its hairline joins at card scale: EnvRow drops them under a 560 container (a phone row that may wrap); here the
	   pills carry no words, so the row stays one line at the preview's ~420 and the joins are the strip's ORDER, as in the film */
	.hero :global(.env-cell.env-cell--flow + .env-cell--flow::before) { display: block; }
	/* M1: the selected place's pill drops its word (the list row's word is the statement's headline; the mark stays) */
	.hero :global(.env-box--current .env-word) { display: none; }
	/* N2: in the ~450px aside the strip is ONE line: the other pills carry their dot only (the state is the dot; the selected place's word is the row's) */
	.hero :global(.env-word-slot), .hero :global(.env-word) { display: none; }
	/* M3: the current place raised as in the film rollback frame (EnvRow's film rule is scoped to .env-box--current; restated here so a
	   pill that does not take that class path still gets it): surface, 1px strong neutral edge, 1px shadow */
	.hero :global(.env-box--current) { background-color: var(--k-surface); border: 1px solid var(--k-line-strong); box-shadow: 0 1px 2px color-mix(in oklab, var(--k-fg) 8%, transparent); }
	/* D1: a mixed wave (data-kinds has two or more kinds) is one dot, never a pie: hide the slices, paint a 6px disc (the colour of the most urgent
	   kind; later rules win, so the order below is least to most urgent) */
	.hero :global(svg.wm[data-kinds*=' ']) { --d: var(--k-success-solid); background: radial-gradient(circle at 50% 50%, var(--d) 0 3px, transparent 3.5px); }
	.hero :global(svg.wm[data-kinds*=' '] > :not(title)) { display: none; }
	.hero :global(svg.wm[data-kinds~='deploying'][data-kinds*=' ']) { --d: var(--k-active-solid); }
	.hero :global(svg.wm[data-kinds~='checking'][data-kinds*=' ']) { --d: var(--k-progress-solid); }
	.hero :global(svg.wm[data-kinds~='rolledBack'][data-kinds*=' ']), .hero :global(svg.wm[data-kinds~='paused'][data-kinds*=' ']), .hero :global(svg.wm[data-kinds~='held'][data-kinds*=' ']) { --d: var(--k-held-solid); }
	.hero :global(svg.wm[data-kinds~='stuck'][data-kinds*=' ']) { --d: var(--k-warning-solid); }
	.hero :global(svg.wm[data-kinds~='failed'][data-kinds*=' ']) { --d: var(--k-danger-solid); }
	.op { gap: 4px; }
	/* the statement: the film banner at card scale (radius 8, 12 inset); held = the banner's muted amber, failing neutral (red only on the marks) */
	.sm { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; min-height: 56px; padding: 8px 12px; border-radius: 8px; border: 1px solid var(--k-line); background: var(--k-surface-2, var(--k-hover)); }
	.sm-held { background: color-mix(in srgb, oklch(0.8 0.03 84) 42%, var(--k-surface)); border-color: color-mix(in srgb, oklch(0.75 0.05 80) 40%, var(--k-line)); }
	:global(.dark) .sm-held { background: color-mix(in srgb, oklch(0.42 0.03 84) 42%, var(--k-surface)); border-color: color-mix(in srgb, oklch(0.5 0.05 80) 40%, var(--k-line)); }
	.sb { flex: 1 1 11rem; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
	.sh { margin: 0; font-size: 14px; line-height: 20px; font-weight: 600; color: var(--k-fg); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.sl { margin: 0; min-width: 0; font-size: 13px; line-height: 20px; color: var(--k-fg-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.sm .btn { flex: none; gap: 8px; margin-left: auto; }
	.deps { list-style: none; margin: 0; padding: 4px 16px 8px; border-top: 1px solid var(--k-line-subtle); display: grid; grid-template-columns: 16px max-content minmax(0, 1fr) max-content max-content; column-gap: 12px; }
	.dc { min-width: 0; overflow: hidden; }
	.dw { grid-column: 4; }
	.da { grid-column: 5; }
	.dc :global(.cid) { min-width: 0; }
	/* M2: the change title shows whole, wrapping to 2 lines (no ellipsis), the meta line under it */
	.dc :global(.cid-title) { white-space: normal; overflow: visible; text-overflow: clip; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; overflow: hidden; }
	.dep { display: grid; grid-column: 1 / -1; grid-template-columns: subgrid; align-items: center; min-height: 36px; padding: 6px 0; }
	.dv { font-family: var(--font-mono, ui-monospace, monospace); font-size: 13px; line-height: 20px; color: var(--k-fg); white-space: nowrap; }
	.dw { font-size: 12px; line-height: 16px; font-weight: 500; color: var(--k-fg); }
	.da { font-size: 12px; line-height: 16px; color: var(--k-fg-subtle); font-variant-numeric: tabular-nums; text-align: right; }
</style>
