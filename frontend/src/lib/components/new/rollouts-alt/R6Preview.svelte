<svelte:options runes={true} />

<script lang="ts">
	/**
	 * R6 PREVIEW (rollouts-alt r6, v2 after Luka 13:21 "preview could be better ... you're copying linear"). Role: ONE rollout at a glance,
	 * drawn as the film's rollout overview at card scale, not a property list. Built only from the film's own pieces:
	 *   title row   AppIdentity (identity convention) . env tag + region                                     mark + state word (12/500)
	 *   facts       THIS rollout only: its state (dot + word, when no statement), its version (mono), its wave ("Wave 2 of 3", muted on the header line after the region) - no sibling strip (Luka 22:36)
	 *   statement   when it is not at rest: the banner's grammar at card scale, a 14/600 headline + ONE chips line (the cause), the one
	 *               action at the right (Roll back / Retry). Held is the film banner's muted amber; failing stays neutral, red only on the mark.
	 *   builds      see D2 below: one row shape per build, title on ONE line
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
	import WaveMark from '$lib/components/WaveMark.svelte';
	import AppIdentity from '../identity/AppIdentity.svelte';
	import { laneOf } from '../Footprint.svelte';
	import { apps, rawAt, approvalTarget, candidateBuilds, type HomeState } from '../data';
	import { envTheme } from '../rollout-view';
	import { getDisplayVersion, formatTimeAgoCompact } from '$lib/utils';
	import { now } from '$lib/stores/time';
	import type { DirItem } from './dir-model';
	import { stateWord, causeOf, markOf, headOf } from './r6-model';
	import { waveMark } from '$lib/view-models/wave-mark';
	import type { Rollout } from '../../../../types';

	let { item, hs }: { item: DirItem; hs: HomeState } = $props();
	const act = $derived(item.act);
	/* M1: ONE word per object = the list row's word (stateWord), never wordText's full clause */
	const word = $derived(stateWord(item));

	/* this place's wave position: the app lane's node whose href is THIS rollout's; "Wave n of m" only when its tier rolls out in waves */
	const A = $derived(apps(hs));
	const appItem = $derived(A.items.find((a) => a.app === item.name) ?? null);
	const lane = $derived(appItem ? laneOf(appItem, A.R.c.m as never, A.R.c.events as never).lane : null);
	const hrefOf = (n: { card: unknown }) => (n.card as { href?: string }).href ?? '';
	const wave = $derived.by((): { n: number; m: number } | null => {
		const ns = (lane?.byTier[item.tier as keyof typeof lane.byTier] ?? []) as { card: { wave?: number | null; href?: string } }[];
		const here = ns.find((n) => hrefOf(n) === item.href);
		const waves = new Set(ns.map((n) => n.card.wave ?? 1));
		return here && waves.size > 1 ? { n: here.card.wave ?? 1, m: waves.size } : null;
	});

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
	/* AD r10 D4: a PAUSED place speaks as a stop too (the row says Paused): its gate card says Paused + its reason, its version row is the ring */
	const paused = $derived(stateWord(item).startsWith('Paused'));
	const waits = $derived(item.state === 'held' || item.state === 'waiting' || paused);
	/* D2 ONE build-row shape for every state: [mark] version (mono) . change title (ONE line, ellipsis) . word . age.
	 *   waiting / held: first row = the version that is WAITING (the gate's first candidate build), a neutral hollow mark (it is not deployed, so never the
	 *   green "healthy" dot) and no word: the statement card above is the only place the state glyph and word appear.
	 *   then the last deploys, each keeping its own honest word ("Healthy" for the build that is running, "Deploying", "Checking"); the failing build's
	 *   mark and word are the statement's, so its row shows the neutral ring and no word. The title shows only where the change is known (the waiting build, the newest deploy). */
	type Build = { key: string; kind: 'waiting' | 'deploy'; mark: Dep['mark'] | 'wait'; version: string; title: string; word: string; age: string };
	const WAIT = waveMark([{ state: 'notreached' }]);
	const chgTitle = $derived(item.change?.title ?? '');
	const builds = $derived.by((): Build[] => {
		const out: Build[] = [];
		/* a PAUSED place has no build waiting: the paused deploy IS its newest history entry (below), drawn as the stop (ring, no word) with its change */
		if (waits && !paused) {
			const cb = candidateBuilds({ app: item.name, href: item.href })[0];
			const version = cb?.build ?? '';
			if (version || chgTitle) out.push({ key: 'waiting', kind: 'waiting', mark: 'wait', version, title: chgTitle || cb?.title || '', word: '', age: cb?.created ? formatTimeAgoCompact(cb.created, $now) : '' });
		}
		const stopped = item.state === 'failing' || paused;
		deps.forEach((d, i) => out.push({ key: d.key, kind: 'deploy', mark: i === 0 && stopped ? 'wait' : d.mark, version: d.version, title: (!waits || paused) && i === 0 && d.version === item.version ? chgTitle : '', word: i === 0 && stopped ? '' : d.word, age: d.age }));
		return out;
	});
	const approve = $derived(item.state === 'waiting' && item.src.kind === 'active' && (item.src.row.row as { needsYou?: boolean }).needsYou ? approveAct(approvalTarget(item.src.row.row as never, hs)) : undefined);
	const tone = $derived(item.state === 'held' || item.state === 'waiting' || paused ? 'held' : item.state === 'failing' ? 'bad' : 'calm');
	const statement = $derived((item.state !== 'rest' && item.state !== 'progress') || paused);
	/* one fact once: the strip's raised box already says "Failing", so a failing statement leads with its cause; a hold leads with its rule */
	const head = $derived(headOf(item));
	const line = $derived(head === word ? causeOf(item) : '');

</script>

<Card icon={EyeOutline} title="Preview" padded={false}>
	{#snippet rollup()}<a class="nav-link t-ui-sm op" href={item.href} data-r6-open>Open rollout<ChevronRightOutline class="h-3 w-3" aria-hidden="true" /></a>{/snippet}
	<div class="pv" data-r6-preview data-key={item.key}>
		<div class="ti">
			<AppIdentity name={item.name} href="/apps/{item.name}" />
			<Chip role="env" theme={envTheme(item.tier)} label={item.tier} wide />
			{#if item.place}<span class="pl">{item.place}</span>{/if}
			{#if wave}<span class="wv" data-r6-wave>Wave {wave.n} of {wave.m}</span>{/if}
		</div>
		<!-- THIS rollout only (Luka 22:36 "i don't understand why single rollout even shows status of other rollouts"): its state, its
		     version, its wave. No sibling strip, no count of other places; the app name links to the app for those. -->
		<!-- one fact once: the build rows below already print this rollout's version and state, so the line carries them only when there are none -->
		{#if !builds.length && (item.version || !statement)}
			<p class="fx" data-r6-facts>
				{#if !builds.length && !statement}<span class="fi"><WaveMark mark={markOf(item)} /><span class="fw">{stateWord(item)}</span></span>{/if}
				{#if !builds.length && item.version}<span class="fi fv">{item.version}</span>{/if}
			</p>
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
					<span class="mk">{#if d.mark === 'wait'}<WaveMark mark={WAIT} />{:else if d.mark === 'done'}<FilmMark mark="done" />{:else}<StatusMark state={d.mark} />{/if}</span>
					<span class="dv" title={d.version}>{#each d.version.split(/(?<=[.\-+_])/) as part, pi (pi)}{#if pi}<wbr />{/if}{part}{/each}</span>
					<span class="dc">{d.title}</span>
					<span class="dw">{d.word}</span>
					<span class="da">{d.age}</span>
				</li>
			{/each}
		</ul>
	{/if}
</Card>

<style>
	.fx { margin: 0; display: flex; flex-wrap: wrap; align-items: center; gap: 4px 16px; min-width: 0; font-size: 12px; line-height: 16px; color: var(--k-fg-muted); }
	.fi { display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; }
	.fi :global(.wm) { margin-left: -4px; }
	.fw { font-weight: 500; color: var(--k-fg); }
	.fv { font-family: var(--font-mono, ui-monospace, monospace); font-size: 13px; line-height: 20px; color: var(--k-fg); }
	.pv { display: flex; flex-direction: column; gap: 16px; padding: 16px; min-width: 0; }
	.ti { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; min-width: 0; }
	.ti :global(.aid-name) { font-weight: 600; }
	.wv { font-size: 12px; line-height: 20px; color: var(--k-fg-muted); white-space: nowrap; }
	.pl { font-size: 13px; line-height: 20px; color: var(--k-fg-muted); }
	.mk { display: inline-grid; flex: none; }
	.op { gap: 4px; }
	/* the statement: the film banner at card scale (radius 8, 12 inset); held = the banner's muted amber, failing neutral (red only on the marks) */
	.sm { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; min-height: 56px; padding: 8px 12px; border-radius: 8px; border: 1px solid var(--k-line); background: var(--k-surface-2, var(--k-hover)); }
	.sm-held { background: color-mix(in srgb, oklch(0.8 0.03 84) 42%, var(--k-surface)); border-color: color-mix(in srgb, oklch(0.75 0.05 80) 40%, var(--k-line)); }
	:global(.dark) .sm-held { background: color-mix(in srgb, oklch(0.42 0.03 84) 42%, var(--k-surface)); border-color: color-mix(in srgb, oklch(0.5 0.05 80) 40%, var(--k-line)); }
	.sb { flex: 1 1 11rem; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
	.sh { margin: 0; font-size: 14px; line-height: 20px; font-weight: 600; color: var(--k-fg); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.sl { margin: 0; min-width: 0; font-size: 13px; line-height: 20px; color: var(--k-fg-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.sm .btn { flex: none; gap: 8px; margin-left: auto; }
	.deps { list-style: none; margin: 0; padding: 4px 16px 8px; border-top: 1px solid var(--k-line-subtle); display: grid; grid-template-columns: 16px fit-content(50%) minmax(0, 1fr) max-content max-content; column-gap: 12px; }
	/* the version track stops at half the card: a long build version wraps at its . - + _ joints instead of pushing the word and age out of the card */
	/* N1: the change title is ONE line with an ellipsis */
	.dc { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 14px; line-height: 20px; color: var(--k-fg-muted); }
	.dep { display: grid; grid-column: 1 / -1; grid-template-columns: subgrid; align-items: center; min-height: 36px; padding: 6px 0; }
	.dv { min-width: 0; font-family: var(--font-mono, ui-monospace, monospace); font-size: 13px; line-height: 20px; color: var(--k-fg); overflow-wrap: anywhere; }
	.dw { font-size: 12px; line-height: 16px; font-weight: 500; color: var(--k-fg); }
	.da { font-size: 12px; line-height: 16px; color: var(--k-fg-subtle); font-variant-numeric: tabular-nums; text-align: right; }
</style>
