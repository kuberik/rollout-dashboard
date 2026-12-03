<svelte:options runes={true} />

<script lang="ts">
	/**
	 * ENVIRONMENTS, ?opt=why (envs-r10 draft, 2026-12-03; .work/review/film-restyle/ENVIRONMENTS-WHY.md). The environment as an OBJECT,
	 * not another list of apps. The operator's questions, one column each, the same columns on every env so the eye runs down them:
	 *   Can it take a deploy?   its deploy window (open / closed and when it opens), approvals waiting, rules holding, a wave mid-flight
	 *   Is it healthy?          its places as env-strip pills with one state mark each; Prod's waves are sub-steps joined by the connector
	 *   What waits to enter?    "N waiting": apps on a newer build in the previous env, listed on demand with what holds each
	 *   How is it set up?       one click: places, wave order, the rules that guard it
	 * FILM-BAR §5a (no coloured text: marks carry state), §5b (only shapes the product draws: env chips, the 28px env pill, StatusMark,
	 * the hairline connector, HoldKindMark, AppGlyph), §5c (counts and "what's next" only; nothing grows with deploys; the waiting list is
	 * capped and on demand). Role: the page's one object, a ledger of environments (Card + rows, the rollout Overview's ledger grammar).
	 * Model: why-model.ts (unit-tested).
	 */
	import { ChevronDoubleRightOutline, ChevronDownOutline, ChevronRightOutline, UserOutline, GridOutline } from 'flowbite-svelte-icons';
	import Card from '$lib/components/Card.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import StatusMark from '$lib/components/StatusMark.svelte';
	import AppGlyph from '$lib/components/AppGlyph.svelte';
	import { href as hrefOf } from '$lib/paths';
	import { envTheme } from '../rollout-view';
	import HoldKindMark from '../HoldKindMark.svelte';
	import { whyEnvs, type WhyEnv, type WhyPlace, type Rule } from './why-model';
	import type { PageProps } from '../pages';
	import './held-amber.css';

	let { state: hs }: PageProps = $props();
	const E = $derived(whyEnvs(hs));
	/* the rollup: places with trouble (failing, held or rolled back), the place-centric triage count */
	const troubled = $derived(E.flatMap((e) => e.places).filter((p) => p.parts.failing || p.parts.held || p.parts.rolledBack).length);
	let open = $state<Record<string, 'waiting' | 'setup' | null>>({});
	const toggle = (tier: string, what: 'waiting' | 'setup') => (open = { ...open, [tier]: open[tier] === what ? null : what });
	const WAIT_CAP = 8;
	const pillWord = (p: WhyPlace) => { const t = p.tallies[0]; return !t ? '' : t.kind === 'healthy' ? 'Healthy' : t.text; };
	const ruleWord: Record<Rule['kind'], string> = { schedule: 'Deploy window', approval: 'Approval', dependency: 'Contract', promotion: 'Promotion', other: 'Rule' };
</script>

{#snippet pill(p: WhyPlace)}
	<a class="pill" href={hrefOf(p.href)} title="{p.label}: {p.tallies.map((t) => t.text).join(' · ')}" data-place={p.key}>
		{#if p.mark}<StatusMark state={p.mark} />{/if}
		<span class="t-ui text-fg">{p.label}</span>
		{#if p.mark !== 'passed'}<span class="t-ui-sm tabular-nums text-fg-muted">{pillWord(p)}</span>{/if}
	</a>
{/snippet}

{#snippet entry(e: WhyEnv)}
	{@const en = e.entry}
	<div class="facts" data-entry>
		{#if en.window}
			<span class="fact"><StatusMark state={en.window.open ? 'passed' : 'held'} /><span class="t-ui text-fg">{en.window.open ? 'Window open' : 'Window closed'}</span>{#if !en.window.open && en.window.opens}<span class="t-ui-sm text-fg-subtle">{en.window.opens}</span>{/if}</span>
		{:else}
			<span class="fact"><StatusMark state="passed" /><span class="t-ui text-fg">Open any time</span></span>
		{/if}
		{#if en.wave || en.approvals || en.held}
			<span class="fact">
				{#if en.wave}<StatusMark state="deploying" /><span class="t-ui-sm text-fg-muted tabular-nums">Wave {en.wave.n} of {en.wave.of}</span>{/if}
				{#if en.approvals}<span class="unit"><StatusMark state="approval" /><span class="t-ui-sm text-fg-muted tabular-nums">{en.approvals} {en.approvals === 1 ? 'approval' : 'approvals'}</span></span>{/if}
				{#if en.held}<span class="unit"><StatusMark state="held" /><span class="t-ui-sm text-fg-muted tabular-nums">{en.held} held</span></span>{/if}
			</span>
		{/if}
	</div>
{/snippet}

{#snippet places(e: WhyEnv)}
	{#if e.waves.length}
		<!-- Prod: its waves as sub-steps in order, one sub-row each, the wave named in the gutter -->
		<ol class="waves" data-waves={e.waves.length}>
			{#each e.waves as w (w.wave)}
				<li class="wave">
					<span class="wl t-meta text-fg-subtle tabular-nums">Wave {w.wave}</span>
					<span class="pills">{#each w.places as p (p.key)}{@render pill(p)}{/each}</span>
				</li>
			{/each}
		</ol>
	{:else}
		<span class="pills">{#each e.places as p (p.key)}{@render pill(p)}{/each}</span>
	{/if}
{/snippet}

<div class="w-full px-4 py-6 sm:px-6" data-environments-page data-held-amber data-opt="EnvsWhy">
	<h1 class="sr-only">Environments</h1>
	{#if !E.length}
		<div class="empty" data-list-empty>
			<GridOutline class="h-5 w-5 text-fg-disabled" aria-hidden="true" />
			<p class="t-ui text-fg">No environments yet</p>
		</div>
	{:else}
		<Card icon={ChevronDoubleRightOutline} title="Environments" padded={false}>
			{#snippet rollup()}<span class="t-card-rollup tabular-nums text-fg-muted" data-why-rollup>{troubled ? `${troubled} ${troubled === 1 ? 'place needs' : 'places need'} a look` : 'Every place healthy'}</span>{/snippet}
			<ul class="ledger m-0 list-none p-0" data-why-ledger>
				{#each E as e (e.tier)}
					{@const o = open[e.tier] ?? null}
					<li class="env" data-env={e.tier}>
						<div class="row">
							<a class="name" href={hrefOf(e.href)} data-env-name><Chip role="env" theme={envTheme(e.tier)} label={e.tier} wide /><span class="t-meta tabular-nums text-fg-subtle">{e.total} {e.total === 1 ? 'app' : 'apps'}</span></a>
							{@render entry(e)}
							<div class="where" data-places>{@render places(e)}</div>
							<div class="acts">
								{#if e.prev}
									{#if e.waiting.length}
										<button type="button" class="act" aria-expanded={o === 'waiting'} onclick={() => toggle(e.tier, 'waiting')} data-waiting={e.waiting.length}><span class="t-ui tabular-nums text-fg">{e.waiting.length} waiting</span><ChevronDownOutline class="h-3 w-3 text-fg-subtle {o === 'waiting' ? 'rotate-180' : ''}" aria-hidden="true" /></button>
									{:else}
										<span class="t-ui-sm text-fg-subtle" data-waiting="0">Nothing waiting</span>
									{/if}
								{/if}
								<button type="button" class="act" aria-expanded={o === 'setup'} onclick={() => toggle(e.tier, 'setup')} data-setup><span class="t-ui-sm text-fg-muted">Setup</span><ChevronDownOutline class="h-3 w-3 text-fg-subtle {o === 'setup' ? 'rotate-180' : ''}" aria-hidden="true" /></button>
							</div>
						</div>
						{#if o === 'waiting'}
							<!-- on demand: the promotion delta from the previous env, capped (FILM-BAR §5c), each with what holds it here -->
							<ul class="drawer m-0 list-none p-0" data-waiting-list>
								{#each e.waiting.slice(0, WAIT_CAP) as w (w.app)}
									<li><a class="wrow" href={hrefOf(w.href)}>
										<AppGlyph name={w.app} size={20} /><span class="t-ui text-fg">{w.app}</span>
										<span class="t-code-sm text-fg-muted">{w.to ?? '—'}</span><span class="text-fg-subtle" aria-hidden="true">←</span><span class="t-code-sm text-fg">{w.from ?? '—'}</span><Chip role="env" theme={envTheme(e.prev!)} label={e.prev!} />
										<span class="cause">{#if w.cause}<StatusMark state={w.mark} /><span class="t-ui-sm text-fg-muted">{w.cause}</span>{:else}<span class="t-ui-sm text-fg-subtle">Next in line</span>{/if}</span>
									</a></li>
								{/each}
								{#if e.waiting.length > WAIT_CAP}<li><a class="wrow nav-link t-ui-sm" href={hrefOf(e.href)}>+{e.waiting.length - WAIT_CAP} more<ChevronRightOutline class="h-3 w-3" aria-hidden="true" /></a></li>{/if}
							</ul>
						{:else if o === 'setup'}
							<!-- reference, not live: what this env is made of and what guards it -->
							<dl class="drawer setup" data-setup-facts>
								<dt class="t-meta text-fg-subtle">Places</dt><dd class="t-ui-sm text-fg tabular-nums">{e.setup.places}{#if e.waves.length} in {e.waves.length} waves: {e.waves.map((w) => w.places.map((p) => p.label).join(', ')).join(' → ')}{/if}</dd>
								<dt class="t-meta text-fg-subtle">Rules</dt>
								<dd class="rules">{#each e.setup.rules as r (r.kind + r.name)}<span class="rule">{#if r.kind === 'schedule'}<HoldKindMark kind="schedule" />{:else if r.kind === 'dependency'}<HoldKindMark kind="dependency" />{:else if r.kind === 'approval'}<UserOutline class="h-3.5 w-3.5 text-fg-muted" aria-hidden="true" />{:else if r.kind === 'promotion'}<ChevronDoubleRightOutline class="h-3.5 w-3.5 text-fg-muted" aria-hidden="true" />{:else}<HoldKindMark kind="check" />{/if}<span class="t-ui-sm text-fg">{r.name}</span><span class="t-meta text-fg-subtle">{ruleWord[r.kind]}</span></span>{:else}<span class="t-ui-sm text-fg-subtle">None</span>{/each}</dd>
							</dl>
						{/if}
					</li>
				{/each}
			</ul>
		</Card>
	{/if}
</div>

<style>
	.empty { display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 48px 16px; text-align: center; }
	.ledger { container: whyledger / inline-size; }
	.env + .env { border-top: 1px solid var(--k-line-subtle); }
	/* one row per env, the same four columns on every env so the eye runs down a column (fluid fr tracks, no fixed rail) */
	.row { display: grid; grid-template-columns: minmax(0, 0.7fr) minmax(0, 1.1fr) minmax(0, 2.4fr) minmax(0, 0.8fr); align-items: center; column-gap: 24px; min-height: 72px; padding: 12px 16px; }
	.name { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; }
	.facts { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
	.fact { display: inline-flex; align-items: center; flex-wrap: wrap; gap: 6px 8px; }
	.unit { display: inline-flex; align-items: center; gap: 6px; }
	.pills { display: inline-flex; flex-wrap: wrap; gap: 6px; }
	/* the env strip's pill: 28 tall, radius 6, a hairline box; one mark, the place's name, its worst count */
	.pill { display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 10px 0 8px; border: 1px solid var(--k-line); border-radius: 6px; background: var(--k-surface); white-space: nowrap; }
	.pill:hover { background: var(--k-hover); }
	.waves { display: flex; flex-direction: column; gap: 6px; margin: 0; padding: 0; list-style: none; }
	.wave { display: grid; grid-template-columns: 56px minmax(0, 1fr); align-items: start; column-gap: 8px; }
	.wl { line-height: 28px; white-space: nowrap; }
	.acts { display: flex; flex-direction: column; align-items: flex-end; gap: 4px; }
	.act { display: inline-flex; align-items: center; gap: 4px; min-height: 28px; padding: 2px 6px; margin-right: -6px; border-radius: 6px; }
	.act:hover, .act[aria-expanded='true'] { background: var(--k-hover); }
	.act:focus-visible, .pill:focus-visible, .name:focus-visible, .wrow:focus-visible { outline: 2px solid var(--focus-ring-color); outline-offset: 2px; }
	.drawer { padding: 4px 16px 12px; }
	.wrow { display: flex; align-items: center; flex-wrap: wrap; gap: 6px 8px; min-height: 36px; padding: 4px 8px; border-radius: 6px; }
	.wrow:hover { background: var(--k-hover); }
	.cause { display: inline-flex; align-items: center; gap: 6px; margin-left: auto; }
	.setup { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 8px 16px; align-items: baseline; margin: 0; }
	.setup dd { margin: 0; }
	.rules { display: flex; flex-wrap: wrap; gap: 6px 16px; }
	.rule { display: inline-flex; align-items: center; gap: 6px; }
	/* phone / narrow card: each env stacks its parts in reading order */
	@container whyledger (max-width: 759px) {
		.row { grid-template-columns: minmax(0, 1fr) auto; row-gap: 12px; }
		.name { flex-direction: row; align-items: center; gap: 8px; }
		.facts, .where { grid-column: 1 / -1; }
		.acts { grid-row: 1; grid-column: 2; flex-direction: row; align-items: center; gap: 8px; }
		.act { min-height: 44px; }
		.cause { margin-left: 0; flex-basis: 100%; padding-left: 28px; }
	}
</style>
