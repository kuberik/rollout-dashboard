<svelte:options runes={true} />

<script lang="ts">
	/**
	 * R6 PREVIEW (rollouts-alt r6, Linear's peek / Vercel's deployment drawer). Role: the selected rollout at a glance, without leaving the list.
	 * Why new: no existing card shows ONE rollout beside a list; it borrows the film's pieces and Card (47 header) and draws nothing of its own:
	 *   title row   AppGlyph . name 14/600 . env tag . region . version (mono 13)                      mark + state word
	 *   env strip   the app's own film strip (StopTrack hero: dev > staging > prod, this rollout's tier raised, a gate on the hairline when it waits)
	 *   change      #PR title . author (when a change is moving)
	 *   reason      the state's one line (neutral ink)
	 *   spark       deploys of THIS rollout, last 7 days (placeholder bars until DirSpark lands)
	 *   actions     "Open rollout" nav-link . Roll back (the one, when failing)
	 * One object, constant size at 10 or 1,000 rollouts.
	 */
	import { EyeOutline, UndoOutline, PlaySolid } from 'flowbite-svelte-icons';
	import Card from '$lib/components/Card.svelte';
	import AppGlyph from '$lib/components/AppGlyph.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import StatusMark from '$lib/components/StatusMark.svelte';
	import CauseText from '$lib/components/CauseText.svelte';
	import FilmMark from '$lib/components/home/film/FilmMark.svelte';
	import StopTrack from '$lib/components/home/film/StopTrack.svelte';
	import { envTheme } from '../rollout-view';
	import R1Spark from './R1Spark.svelte';
	import type { DirItem } from './dir-model';
	import type { Track } from '$lib/components/home/film/home-film';

	let { item, track }: { item: DirItem; track: Track } = $props();
	const who = $derived(item.change ? [item.change.ref, item.change.person].filter(Boolean).join(' · ') : '');
	const act = $derived(item.act);
</script>

<Card icon={EyeOutline} title="Preview" padded={false}>
	<div class="pv" data-r6-preview data-key={item.key}>
		<div class="ti">
			<AppGlyph name={item.name} size={20} />
			<span class="nm">{item.name}</span>
			<Chip role="env" theme={envTheme(item.tier)} label={item.tier} wide />
			{#if item.place}<span class="pl">{item.place}</span>{/if}
			{#if item.version}<span class="vs">{item.version}</span>{/if}
		</div>
		<div class="st" data-r6-state>
			<span class="mk">{#if item.mark === 'done'}<FilmMark mark="done" />{:else if item.mark === 'rolledback'}<FilmMark mark="back" />{:else}<StatusMark state={item.mark} recovered={item.recovered} />{/if}</span>
			<span class="wd">{#if typeof item.word === 'string'}{item.word}{:else}<CauseText parts={item.word} />{/if}</span>
			{#if item.detail}<span class="dt" title={item.detail}>{item.detail}</span>{/if}
		</div>
		<div class="tk" data-r6-track><StopTrack {track} size="hero" /></div>
		{#if item.change}
			<p class="ch" data-r6-change><span class="ct">{item.change.title}</span>{#if who}<span class="cw">{who}</span>{/if}</p>
		{/if}
		<div class="sp"><R1Spark bars={item.spark} label="Deploys per day, last 7 days" /></div>
		<div class="ac">
			<a class="nav-link t-ui-sm" href={item.href} data-r6-open>Open rollout ›</a>
			{#if act}
				{@const Icon = act.key === 'retry' ? PlaySolid : UndoOutline}
				{#if act.href}<a class="btn btn-secondary btn-sm" href={act.href} data-row-act={act.key}><Icon class="h-4 w-4" aria-hidden="true" />{act.label}</a>
				{:else}<button type="button" class="btn btn-secondary btn-sm" disabled title={act.title} data-row-act={act.key}><Icon class="h-4 w-4" aria-hidden="true" />{act.label}</button>{/if}
			{/if}
		</div>
	</div>
</Card>

<style>
	.pv { display: flex; flex-direction: column; gap: 16px; padding: 16px; min-width: 0; }
	.ti { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; min-width: 0; }
	.nm { font-size: 14px; line-height: 20px; font-weight: 600; letter-spacing: -0.004em; color: var(--k-fg); overflow-wrap: anywhere; }
	.pl { font-size: 13px; line-height: 20px; color: var(--k-fg-muted); }
	.vs { margin-left: auto; font-family: var(--font-mono, ui-monospace, monospace); font-size: 13px; line-height: 20px; color: var(--k-fg-muted); }
	.st { display: flex; align-items: center; gap: 8px; min-width: 0; font-size: 13px; line-height: 20px; color: var(--k-fg); }
	.mk { display: inline-grid; flex: none; }
	.wd { font-weight: 500; }
	.dt { color: var(--k-fg-subtle); min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.tk { overflow-x: auto; scrollbar-width: none; }
	.ch { margin: 0; display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 8px; font-size: 13px; line-height: 20px; }
	.ct { color: var(--k-fg); min-width: 0; overflow-wrap: anywhere; }
	.cw { color: var(--k-fg-subtle); white-space: nowrap; }
	.sp { max-width: 160px; }
	.ac { display: flex; align-items: center; justify-content: space-between; gap: 16px; }
	.ac .btn { gap: 8px; }
</style>
