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
	import { EyeOutline, UndoOutline, PlaySolid, ChevronRightOutline } from 'flowbite-svelte-icons';
	import Card from '$lib/components/Card.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import StatusMark from '$lib/components/StatusMark.svelte';
	import CauseText from '$lib/components/CauseText.svelte';
	import FilmMark from '$lib/components/home/film/FilmMark.svelte';
	import PromotionLane from '$lib/components/PromotionLane.svelte';
	import AppIdentity from '../identity/AppIdentity.svelte';
	import ChangeIdentity from '../identity/ChangeIdentity.svelte';
	import { changeRef } from '../identity/identity';
	import { laneOf } from '../Footprint.svelte';
	import { apps, rawAt, failureRecovered, type HomeState } from '../data';
	import { envTheme } from '../rollout-view';
	import { getDisplayVersion, formatTimeAgoCompact } from '$lib/utils';
	import { now } from '$lib/stores/time';
	import { wordText, type DirItem } from './dir-model';
	import type { Rollout } from '../../../../types';

	let { item, hs }: { item: DirItem; hs: HomeState } = $props();
	const act = $derived(item.act);
	const word = $derived(wordText(item.word));

	/* the hero: the app page's own strip, the film look, this rollout's box raised */
	const A = $derived(apps(hs));
	const appItem = $derived(A.items.find((a) => a.app === item.name) ?? null);
	const lane = $derived(appItem ? laneOf(appItem, A.R.c.m as never, A.R.c.events as never).lane : null);
	const rname = $derived(item.href.split(/[?#]/)[0]!.split('/').filter(Boolean).pop() ?? item.name);
	const hrefFor = (n: { card: unknown }) => (n.card as { href?: string }).href ?? '';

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
	const ref = $derived(item.change?.ref ? changeRef({ ref: item.change.ref }) : null);
	const tone = $derived(item.state === 'held' || item.state === 'waiting' ? 'held' : item.state === 'failing' ? 'bad' : 'calm');
	const statement = $derived(item.state !== 'rest' && item.state !== 'progress');
	/* one fact once: the strip's raised box already says "Failing", so a failing statement leads with its cause; a hold leads with its rule */
	const head = $derived(item.state === 'failing' && item.detail ? item.detail : word);
	const line = $derived(head === word ? item.detail : '');
</script>

<Card icon={EyeOutline} title="Preview" padded={false}>
	{#snippet rollup()}<a class="nav-link t-ui-sm op" href={item.href} data-r6-open>Open rollout<ChevronRightOutline class="h-3 w-3" aria-hidden="true" /></a>{/snippet}
	<div class="pv" data-r6-preview data-key={item.key}>
		<div class="ti">
			<AppIdentity name={item.name} />
			<Chip role="env" theme={envTheme(item.tier)} label={item.tier} wide />
			{#if item.place}<span class="pl">{item.place}</span>{/if}
			{#if !statement}
				<span class="st" data-r6-state>
					<span class="mk">{#if item.mark === 'done'}<FilmMark mark="done" />{:else if item.mark === 'rolledback'}<FilmMark mark="back" />{:else}<StatusMark state={item.mark} recovered={item.recovered} />{/if}</span>
					<span class="wd">{#if typeof item.word === 'string'}{item.word}{:else}<CauseText parts={item.word} />{/if}</span>
				</span>
			{/if}
		</div>
		{#if lane}
			<div class="hero" data-r6-strip><PromotionLane {lane} film sites youAreHere current={{ ns: item.ns, name: rname }} {hrefFor} recovered={(n) => failureRecovered(hrefFor(n))} /></div>
		{/if}
		{#if statement}
			<!-- the banner's grammar at card scale: headline + one chips line, the one action at the right -->
			<div class="sm sm-{tone}" data-r6-statement>
				<span class="mk"><StatusMark state={item.mark === 'done' || item.mark === 'rolledback' ? 'held' : item.mark} recovered={item.recovered} /></span>
				<div class="sb">
					<p class="sh">{head}</p>
					{#if line}<p class="sl">{line}</p>{/if}
				</div>
				{#if act}
					{@const Icon = act.key === 'retry' ? PlaySolid : UndoOutline}
					{#if act.href}<a class="btn btn-secondary btn-sm" href={act.href} data-row-act={act.key}><Icon class="h-4 w-4" aria-hidden="true" />{act.label}</a>
					{:else}<button type="button" class="btn btn-secondary btn-sm" disabled title={act.title} data-row-act={act.key}><Icon class="h-4 w-4" aria-hidden="true" />{act.label}</button>{/if}
				{/if}
			</div>
		{/if}
	</div>
	{#if item.change || item.version}
		<div class="sub" data-r6-change>
			<span class="sub-t">Change</span>
			<div class="chg">
				{#if item.change}<ChangeIdentity title={item.change.title} {ref} author={item.change.person} layout="inline" />{:else}<span class="muted">No change moving</span>{/if}
				{#if item.version}<span class="vs">{item.version}</span>{/if}
			</div>
		</div>
	{/if}
	{#if deps.length}
		<div class="sub" data-r6-deploys>
			<span class="sub-t">Last deploys</span>
			<ul class="deps">
				{#each deps as d (d.key)}
					<li class="dep">
						<span class="mk">{#if d.mark === 'done'}<FilmMark mark="done" />{:else}<StatusMark state={d.mark} />{/if}</span>
						<span class="dv">{d.version}</span>
						<span class="dw">{d.word}</span>
						<span class="da">{d.age}</span>
					</li>
				{/each}
			</ul>
		</div>
	{/if}
</Card>

<style>
	.pv { display: flex; flex-direction: column; gap: 16px; padding: 16px; min-width: 0; }
	.ti { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; min-width: 0; }
	.ti :global(.aid-name) { font-weight: 600; }
	.pl { font-size: 13px; line-height: 20px; color: var(--k-fg-muted); }
	.st { margin-left: auto; display: inline-flex; align-items: center; gap: 8px; font-size: 12px; line-height: 16px; font-weight: 500; color: var(--k-fg); white-space: nowrap; }
	.mk { display: inline-grid; flex: none; }
	.hero { min-width: 0; overflow-x: auto; scrollbar-width: none; padding: 4px 0; }
	/* the film strip keeps its hairline joins at card scale: EnvRow drops them under a 560 container (a phone row that may wrap); here the
	   pills carry no words, so the row stays one line at the preview's ~420 and the joins are the strip's ORDER, as in the film */
	.hero :global(.env-cell.env-cell--flow + .env-cell--flow::before) { display: block; }
	.op { gap: 4px; }
	/* the statement: the film banner at card scale (radius 8, 12 inset); held = the banner's muted amber, failing neutral (red only on the marks) */
	.sm { display: flex; align-items: center; gap: 12px; min-height: 56px; padding: 8px 12px; border-radius: 8px; border: 1px solid var(--k-line); background: var(--k-surface-2, var(--k-hover)); }
	.sm-held { background: color-mix(in oklch, oklch(0.8 0.03 84) 42%, var(--k-surface)); border-color: color-mix(in oklch, oklch(0.75 0.05 80) 40%, var(--k-line)); }
	:global(.dark) .sm-held { background: color-mix(in oklch, oklch(0.42 0.03 84) 42%, var(--k-surface)); border-color: color-mix(in oklch, oklch(0.5 0.05 80) 40%, var(--k-line)); }
	.sb { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
	.sh { margin: 0; font-size: 14px; line-height: 20px; font-weight: 600; color: var(--k-fg); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.sl { margin: 0; min-width: 0; font-size: 13px; line-height: 20px; color: var(--k-fg-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.sm .btn { flex: none; gap: 8px; }
	.sub { border-top: 1px solid var(--k-line-subtle); padding: 12px 16px; display: flex; flex-direction: column; gap: 8px; min-width: 0; }
	.sub-t { font-size: 12px; line-height: 16px; font-weight: 500; color: var(--k-fg-subtle); }
	.chg { display: flex; align-items: baseline; gap: 12px; min-width: 0; }
	.chg :global(.cid) { flex: 1 1 auto; min-width: 0; }
	.muted { font-size: 13px; line-height: 20px; color: var(--k-fg-subtle); }
	.vs { margin-left: auto; flex: none; font-family: var(--font-mono, ui-monospace, monospace); font-size: 13px; line-height: 20px; color: var(--k-fg-muted); }
	.deps { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: 16px max-content minmax(0, 1fr) max-content; column-gap: 12px; }
	.dep { display: grid; grid-column: 1 / -1; grid-template-columns: subgrid; align-items: center; min-height: 32px; }
	.dv { font-family: var(--font-mono, ui-monospace, monospace); font-size: 13px; line-height: 20px; color: var(--k-fg); white-space: nowrap; }
	.dw { font-size: 12px; line-height: 16px; font-weight: 500; color: var(--k-fg); }
	.da { font-size: 12px; line-height: 16px; color: var(--k-fg-subtle); font-variant-numeric: tabular-nums; text-align: right; }
</style>
